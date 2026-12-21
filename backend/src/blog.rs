//! Static blog pipeline. `bloggen` runs this at build time; the server only
//! reads the JSON it produces.

use serde::{Deserialize, Serialize};
use std::collections::hash_map::DefaultHasher;
use std::collections::{HashMap, HashSet};
use std::hash::{Hash, Hasher};
use std::path::Path;

pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FrontMatter {
    pub title: String,
    pub date: String,
    pub slug: String,
    pub summary: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub cover: Option<String>,
    #[serde(default)]
    pub draft: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TocItem {
    pub level: u8,
    pub text: String,
    pub id: String,
}

/// Which section of the blog a post belongs to, decided by its parent folder.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Article,
    Project,
}

/// One entry in a project's sidebar.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Chapter {
    pub slug: String,
    pub title: String,
    /// Sidebar depth, from the file name: `02-a.md` is 1, `02.1-b.md` is 2.
    pub level: u8,
    pub html: String,
    pub toc: Vec<TocItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Post {
    pub kind: Kind,
    /// Projects only; empty for articles.
    pub chapters: Vec<Chapter>,
    #[serde(flatten)]
    pub front_matter: FrontMatter,
    /// Full post HTML (every page concatenated) — used for SEO / no-JS fallback.
    pub html: String,
    /// Rendered HTML for each page, split on page-break markers in the source.
    /// Always has at least one entry.
    pub pages: Vec<String>,
    #[serde(rename = "pageCount")]
    pub page_count: u32,
    pub toc: Vec<TocItem>,
    #[serde(rename = "readingMinutes")]
    pub reading_minutes: u32,
}

/// A line consisting solely of one of these (after trimming) starts a new page.
const PAGE_BREAK_MARKERS: &[&str] = &["<!-- pagebreak -->", "<!--pagebreak-->", "+++"];

/// Split a markdown body into page chunks on page-break marker lines. Always
/// returns at least one chunk.
fn split_pages(body: &str) -> Vec<String> {
    let mut pages: Vec<String> = vec![String::new()];
    for line in body.split_inclusive('\n') {
        if PAGE_BREAK_MARKERS.contains(&line.trim()) {
            pages.push(String::new());
        } else {
            pages.last_mut().unwrap().push_str(line);
        }
    }
    let mut out: Vec<String> = pages
        .into_iter()
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty())
        .collect();
    if out.is_empty() {
        out.push(String::new());
    }
    out
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IndexEntry {
    pub title: String,
    pub date: String,
    pub slug: String,
    pub summary: String,
    pub tags: Vec<String>,
    pub cover: Option<String>,
    pub kind: Kind,
    #[serde(rename = "chapterCount")]
    pub chapter_count: u32,
}

fn slugify(s: &str) -> String {
    let mut out = String::new();
    let mut prev_dash = false;
    for c in s.chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c.to_ascii_lowercase());
            prev_dash = false;
        } else if !prev_dash {
            out.push('-');
            prev_dash = true;
        }
    }
    out.trim_matches('-').to_string()
}

fn split_front_matter(raw: &str) -> (String, String) {
    let raw = raw.replace("\r\n", "\n");
    if let Some(rest) = raw.strip_prefix("---\n") {
        if let Some(end) = rest.find("\n---\n") {
            return (rest[..end].to_string(), rest[end + 5..].to_string());
        }
        if let Some(end) = rest.find("\n---") {
            return (rest[..end].to_string(), String::new());
        }
    }
    (String::new(), raw)
}

fn parse_front_matter(fm: &str) -> Result<FrontMatter> {
    let mut title = None;
    let mut date = None;
    let mut slug = None;
    let mut summary = None;
    let mut tags = Vec::new();
    let mut cover = None;
    let mut draft = false;
    for line in fm.lines() {
        let Some((k, v)) = line.split_once(':') else {
            continue;
        };
        let v = v.trim().trim_matches(|c| c == '"' || c == '\'');
        match k.trim() {
            "title" => title = Some(v.to_string()),
            "date" => date = Some(v.to_string()),
            "slug" => slug = Some(v.to_string()),
            "summary" => summary = Some(v.to_string()),
            "cover" if !v.is_empty() => cover = Some(v.to_string()),
            "draft" => draft = v == "true",
            "tags" => {
                let inner = v.trim_start_matches('[').trim_end_matches(']');
                tags = inner
                    .split(',')
                    .map(|t| t.trim().trim_matches(|c| c == '"' || c == '\'').to_string())
                    .filter(|t| !t.is_empty())
                    .collect();
            }
            _ => {}
        }
    }
    Ok(FrontMatter {
        title: title.ok_or("front-matter: title missing")?,
        date: date.ok_or("front-matter: date missing")?,
        slug: slug.ok_or("front-matter: slug missing")?,
        summary: summary.ok_or("front-matter: summary missing")?,
        tags,
        cover,
        draft,
    })
}

fn hashed_name(bytes: &[u8], name: &str) -> String {
    let mut h = DefaultHasher::new();
    bytes.hash(&mut h);
    let stem = Path::new(name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("img");
    let ext = Path::new(name)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("bin");
    format!("{}-{:08x}.{}", slugify(stem), (h.finish() as u32), ext)
}

/// Markdown files of a project besides index.md, in file-name order.
fn chapter_files(dir: &Path) -> Result<Vec<String>> {
    let mut names: Vec<String> = std::fs::read_dir(dir)?
        .filter_map(|e| e.ok())
        .filter(|e| e.path().is_file())
        .map(|e| e.file_name().to_string_lossy().to_string())
        .filter(|n| n.ends_with(".md") && n != "index.md")
        .collect();
    names.sort();
    Ok(names)
}

/// Depth given by a `02.1.3-` style file-name prefix.
fn chapter_level(name: &str) -> u8 {
    let number: String = name
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == '.')
        .collect();
    number.split('.').filter(|p| !p.is_empty()).count().max(1) as u8
}

/// Value of the title line in an optional chapter front matter.
fn chapter_title(fm: &str) -> Option<String> {
    fm.lines()
        .filter_map(|l| l.split_once(':'))
        .find(|(k, _)| k.trim() == "title")
        .map(|(_, v)| v.trim().trim_matches(|c| c == '"' || c == '\'').to_string())
        .filter(|v| !v.is_empty())
}

/// Text of the first heading in a markdown chunk (ignoring fenced code).
fn first_heading(md: &str) -> Option<String> {
    let (_, toc) = markdown_to_html(md, &mut HashSet::new(), &HashMap::new());
    toc.first().map(|t| t.text.clone())
}

fn unique(base: &str, used: &mut HashSet<String>) -> String {
    let base = if base.is_empty() { "section" } else { base };
    let mut id = base.to_string();
    let mut n = 1;
    while !used.insert(id.clone()) {
        n += 1;
        id = format!("{base}-{n}");
    }
    id
}

/// Render one post directory. Copies its images into `assets_out/<slug>/` and
/// rewrites relative `./images/...` links to `/blog-assets/<slug>/<hashed>`.
pub fn render_post(dir: &Path, assets_out: &Path, kind: Kind) -> Result<Post> {
    let raw = std::fs::read_to_string(dir.join("index.md"))?;
    let (fm_raw, body) = split_front_matter(&raw);
    let fm = parse_front_matter(&fm_raw)?;

    // Copy images and build a rewrite map.
    let mut rewrites: Vec<(String, String)> = Vec::new();
    let img_dir = dir.join("images");
    let out_dir = assets_out.join(&fm.slug);
    // start clean, so replaced or removed images do not stay published
    if out_dir.is_dir() {
        std::fs::remove_dir_all(&out_dir)?;
    }
    if img_dir.is_dir() {
        std::fs::create_dir_all(&out_dir)?;
        let mut entries: Vec<_> = std::fs::read_dir(&img_dir)?
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_file())
            .collect();
        entries.sort();
        for path in entries {
            let name = path.file_name().unwrap().to_string_lossy().to_string();
            if name == ".gitkeep" {
                continue;
            }
            let bytes = std::fs::read(&path)?;
            let hashed = hashed_name(&bytes, &name);
            std::fs::write(out_dir.join(&hashed), &bytes)?;
            let public = format!("/blog-assets/{}/{}", fm.slug, hashed);
            rewrites.push((format!("./images/{name}"), public.clone()));
            rewrites.push((format!("images/{name}"), public));
        }
    }
    let rewrite = |text: &str| {
        rewrites
            .iter()
            .fold(text.to_string(), |acc, (from, to)| acc.replace(from, to))
    };

    let cover = fm.cover.as_deref().map(rewrite);
    let body = rewrite(&body);
    let mut words = body.split_whitespace().count();

    let mut ids = HashSet::new();
    let mut pages: Vec<String> = Vec::new();
    let mut toc: Vec<TocItem> = Vec::new();
    let mut chapters: Vec<Chapter> = Vec::new();

    match kind {
        Kind::Article => {
            // Render each page separately; the table of contents spans the whole post.
            for src in split_pages(&body) {
                let (h, mut t) = markdown_to_html(&src, &mut ids, &HashMap::new());
                pages.push(h);
                toc.append(&mut t);
            }
        }
        Kind::Project => {
            // Every page of every markdown file is one chapter:
            // (file name, title, markdown).
            let mut sources: Vec<(String, String, String)> = Vec::new();
            // index.md is always the first, top-level chapter
            for (i, part) in split_pages(&body).into_iter().enumerate() {
                let title = first_heading(&part).unwrap_or_else(|| {
                    if i == 0 {
                        "Introduction".into()
                    } else {
                        format!("Part {}", i + 1)
                    }
                });
                sources.push(("index.md".into(), title, part));
            }
            for name in chapter_files(dir)? {
                let (fm_ch, text) = split_front_matter(&std::fs::read_to_string(dir.join(&name))?);
                let text = rewrite(&text);
                words += text.split_whitespace().count();
                let stem = name.trim_end_matches(".md").trim_start_matches(|c: char| {
                    c.is_ascii_digit() || matches!(c, '-' | '_' | '.')
                });
                for (i, part) in split_pages(&text).into_iter().enumerate() {
                    let title = chapter_title(&fm_ch)
                        .filter(|_| i == 0)
                        .or_else(|| first_heading(&part))
                        .unwrap_or_else(|| stem.replace(['-', '_'], " "));
                    sources.push((name.clone(), title, part));
                }
            }

            // Slugs first, so chapters can link to each other by file name.
            let mut slugs = HashSet::new();
            let mut by_file: HashMap<String, String> = HashMap::new();
            let named: Vec<(u8, String, String, String)> = sources
                .into_iter()
                .map(|(file_name, title, md)| {
                    let slug = unique(&slugify(&title), &mut slugs);
                    by_file
                        .entry(file_name.clone())
                        .or_insert_with(|| format!("/blog/projects/{}/{}", fm.slug, slug));
                    (chapter_level(&file_name), slug, title, md)
                })
                .collect();
            for (level, slug, title, md) in named {
                // ids only need to be unique within the chapter being shown
                let (html, toc) = markdown_to_html(&md, &mut HashSet::new(), &by_file);
                chapters.push(Chapter {
                    slug,
                    title,
                    level,
                    html,
                    toc,
                });
            }
        }
    }

    let html = match kind {
        Kind::Article => pages.join("\n"),
        Kind::Project => String::new(),
    };
    let page_count = pages.len() as u32;

    Ok(Post {
        kind,
        chapters,
        front_matter: FrontMatter { cover, ..fm },
        html,
        pages,
        page_count,
        toc,
        reading_minutes: (words as u32 / 200).max(1),
    })
}

fn esc(c: char, out: &mut String) {
    match c {
        '&' => out.push_str("&amp;"),
        '<' => out.push_str("&lt;"),
        '>' => out.push_str("&gt;"),
        '"' => out.push_str("&quot;"),
        _ => out.push(c),
    }
}

const KEYWORDS: &[&str] = &[
    "fn", "let", "mut", "const", "static", "struct", "enum", "impl", "trait", "pub", "use", "mod",
    "match", "if", "else", "for", "while", "loop", "return", "break", "continue", "as", "in",
    "where", "async", "await", "move", "ref", "dyn", "self", "Self", "super", "crate", "type",
    "unsafe", "extern", "int", "char", "void", "float", "double", "long", "short", "unsigned",
    "signed", "typedef", "sizeof", "goto", "switch", "case", "default", "function", "var", "new",
    "class", "import", "export", "from", "def", "None", "True", "False", "null", "true", "false",
];

/// Tiny highlighter: escapes HTML, then wraps comments, strings, numbers and a
/// shared keyword set. `diff` blocks colour added / removed lines instead.
fn highlight(lang: &str, src: &str) -> String {
    let mut out = String::with_capacity(src.len() * 2);
    if matches!(lang, "" | "text" | "txt" | "console" | "output") {
        src.chars().for_each(|c| esc(c, &mut out));
        return out;
    }
    if lang == "diff" {
        for line in src.split_inclusive('\n') {
            let class = match line.chars().next() {
                Some('+') => Some("tok-add"),
                Some('-') => Some("tok-del"),
                _ => None,
            };
            if let Some(class) = class {
                out.push_str(&format!("<span class=\"{class}\">"));
            }
            line.chars().for_each(|c| esc(c, &mut out));
            if class.is_some() {
                out.push_str("</span>");
            }
        }
        return out;
    }

    let hash_comments = matches!(
        lang,
        "python"
            | "py"
            | "sh"
            | "bash"
            | "shell"
            | "toml"
            | "yaml"
            | "yml"
            | "make"
            | "makefile"
            | "cmake"
            | "ruby"
            | "dockerfile"
    );
    let dash_comments = matches!(lang, "sql" | "lua" | "haskell");
    let slash_comments = !hash_comments && !dash_comments;

    let b: Vec<char> = src.chars().collect();
    let at = |i: usize| b.get(i).copied().unwrap_or('\0');
    let span = |out: &mut String, class: &str, chars: &[char]| {
        out.push_str(&format!("<span class=\"{class}\">"));
        chars.iter().for_each(|&c| esc(c, out));
        out.push_str("</span>");
    };
    let mut i = 0;
    while i < b.len() {
        let c = b[i];
        let start = i;
        if (slash_comments && c == '/' && at(i + 1) == '/')
            || (hash_comments && c == '#')
            || (dash_comments && c == '-' && at(i + 1) == '-')
        {
            while i < b.len() && b[i] != '\n' {
                i += 1;
            }
            span(&mut out, "tok-com", &b[start..i]);
        } else if slash_comments && c == '/' && at(i + 1) == '*' {
            i += 2;
            while i < b.len() && !(b[i] == '*' && at(i + 1) == '/') {
                i += 1;
            }
            i = (i + 2).min(b.len());
            span(&mut out, "tok-com", &b[start..i]);
        } else if c == '"'
            // In Rust a lone quote is usually a lifetime, not a string.
            || (c == '\''
                && (!matches!(lang, "rust" | "rs") || at(i + 1) == '\\' || at(i + 2) == '\''))
        {
            i += 1;
            while i < b.len() && b[i] != c {
                i += if b[i] == '\\' { 2 } else { 1 };
            }
            i = (i + 1).min(b.len());
            span(&mut out, "tok-str", &b[start..i]);
        } else if c.is_ascii_digit() {
            while i < b.len() && (b[i].is_ascii_alphanumeric() || b[i] == '.' || b[i] == '_') {
                i += 1;
            }
            span(&mut out, "tok-num", &b[start..i]);
        } else if c.is_ascii_alphabetic() || c == '_' {
            while i < b.len() && (b[i].is_ascii_alphanumeric() || b[i] == '_') {
                i += 1;
            }
            let word: String = b[start..i].iter().collect();
            if KEYWORDS.contains(&word.as_str()) {
                span(&mut out, "tok-kw", &b[start..i]);
            } else if at(i) == '(' {
                span(&mut out, "tok-fn", &b[start..i]);
            } else {
                out.push_str(&word);
            }
        } else {
            esc(c, &mut out);
            i += 1;
        }
    }
    out
}

/// `rust,ignore` / `c title` -> `rust` / `c`, safe to use inside an attribute.
fn code_lang(info: &str) -> String {
    info.split([',', ' ', '{'])
        .next()
        .unwrap_or("")
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '+' | '_'))
        .collect::<String>()
        .to_ascii_lowercase()
}

/// A fence such as ```rust src/main.rs names the file the code belongs to.
fn code_file(info: &str) -> String {
    info.split_whitespace()
        .nth(1)
        .unwrap_or("")
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '/'))
        .collect()
}

fn markdown_to_html(
    md: &str,
    ids: &mut HashSet<String>,
    links: &HashMap<String, String>,
) -> (String, Vec<TocItem>) {
    use pulldown_cmark::{CodeBlockKind, Event, HeadingLevel, Options, Parser, Tag, TagEnd};

    let mut opts = Options::empty();
    opts.insert(Options::ENABLE_TABLES);
    opts.insert(Options::ENABLE_STRIKETHROUGH);
    opts.insert(Options::ENABLE_FOOTNOTES);
    opts.insert(Options::ENABLE_TASKLISTS);
    // > [!NOTE] style callouts
    opts.insert(Options::ENABLE_GFM);
    // $inline$ and $$display$$ LaTeX, typeset by KaTeX in the browser
    opts.insert(Options::ENABLE_MATH);

    let level_num = |level: HeadingLevel| match level {
        HeadingLevel::H1 => 1u8,
        HeadingLevel::H2 => 2,
        HeadingLevel::H3 => 3,
        HeadingLevel::H4 => 4,
        HeadingLevel::H5 => 5,
        HeadingLevel::H6 => 6,
    };

    let mut toc = Vec::new();
    // Two-pass so headings can be rewritten with a stable id anchor.
    let mut in_heading: Option<(u8, String, Vec<Event>)> = None;
    // Buffer fenced code so we can syntax-highlight it.
    let mut in_code: Option<(String, String)> = None; // (lang, source)
    let mut code_name = String::new(); // file named in the fence, if any
    let mut out: Vec<Event> = Vec::new();

    for event in Parser::new_ext(md, opts) {
        // [text](./02-other.md#part) -> the other chapter's page
        let event = match event {
            Event::Start(Tag::Link {
                link_type,
                dest_url,
                title,
                id,
            }) => {
                let (path, hash) = match dest_url.split_once('#') {
                    Some((p, h)) => (p, format!("#{h}")),
                    None => (&*dest_url, String::new()),
                };
                let dest_url = match links.get(path.trim_start_matches("./")) {
                    Some(to) => format!("{to}{hash}").into(),
                    None => dest_url,
                };
                Event::Start(Tag::Link {
                    link_type,
                    dest_url,
                    title,
                    id,
                })
            }
            other => other,
        };
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                in_heading = Some((level_num(level), String::new(), Vec::new()));
            }
            Event::End(TagEnd::Heading(_)) => {
                if let Some((lvl, text, inner)) = in_heading.take() {
                    let id = unique(&slugify(&text), ids);
                    out.push(Event::Html(format!("<h{lvl} id=\"{id}\">").into()));
                    out.extend(inner);
                    out.push(Event::Html(format!("</h{lvl}>").into()));
                    toc.push(TocItem {
                        level: lvl,
                        id,
                        text,
                    });
                }
            }
            Event::Start(Tag::CodeBlock(CodeBlockKind::Fenced(info))) => {
                in_code = Some((code_lang(&info), String::new()));
                code_name = code_file(&info);
            }
            Event::Start(Tag::CodeBlock(CodeBlockKind::Indented)) => {
                in_code = Some((String::new(), String::new()));
            }
            Event::End(TagEnd::CodeBlock) => {
                if let Some((lang, src)) = in_code.take() {
                    out.push(Event::Html(
                        format!(
                            "<pre data-lang=\"{lang}\"{}><code class=\"language-{lang}\">{}</code></pre>",
                            if code_name.is_empty() {
                                String::new()
                            } else {
                                format!(" data-file=\"{code_name}\"")
                            },
                            highlight(&lang, &src)
                        )
                        .into(),
                    ));
                }
            }
            Event::Text(ref t) if in_code.is_some() => {
                if let Some((_, ref mut src)) = in_code {
                    src.push_str(t);
                }
            }
            other => {
                if let Some((_, ref mut text, ref mut inner)) = in_heading {
                    if let Event::Text(ref t) | Event::Code(ref t) | Event::InlineMath(ref t) =
                        other
                    {
                        text.push_str(t);
                    }
                    inner.push(other);
                } else {
                    out.push(other);
                }
            }
        }
    }

    let mut html = String::new();
    pulldown_cmark::html::push_html(&mut html, out.into_iter());
    (html, toc)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_fence_can_name_its_file() {
        assert_eq!(code_file("rust src/state.rs"), "src/state.rs");
        assert_eq!(code_file("rust"), "");
        let (html, _) = markdown_to_html(
            "```rust src/main.rs\nfn main() {}\n```\n",
            &mut HashSet::new(),
            &HashMap::new(),
        );
        assert!(html.contains("data-file=\"src/main.rs\""), "{html}");
        assert!(html.contains("data-lang=\"rust\""));
    }

    #[test]
    fn front_matter_and_toc() {
        let (fm_raw, body) = split_front_matter(
            "---\ntitle: T\ndate: 2026-01-01\nslug: t\nsummary: s\ntags: [a, b]\n---\n## Hi\ntext",
        );
        let fm = parse_front_matter(&fm_raw).unwrap();
        assert_eq!(fm.slug, "t");
        assert_eq!(fm.tags, vec!["a", "b"]);
        let (html, toc) = markdown_to_html(&body, &mut HashSet::new(), &HashMap::new());
        assert!(html.contains("<h2 id=\"hi\">Hi</h2>"), "got: {html}");
        assert_eq!(toc[0].id, "hi");
        assert_eq!(toc[0].text, "Hi");
    }

    #[test]
    fn latex_is_marked_up_and_left_unparsed() {
        let md = "a $x_i * y_i$ b\n\n$$\n\\sum_{i} a_i\n$$\n\ncost \\$5";
        let (html, _) = markdown_to_html(md, &mut HashSet::new(), &HashMap::new());
        assert!(
            html.contains("<span class=\"math math-inline\">x_i * y_i</span>"),
            "got: {html}"
        );
        assert!(
            html.contains("<span class=\"math math-display\">"),
            "got: {html}"
        );
        assert!(html.contains("\\sum_{i} a_i"), "got: {html}");
        assert!(html.contains("cost $5"), "got: {html}");
    }

    #[test]
    fn page_breaks_split_the_body() {
        assert_eq!(split_pages("only one page").len(), 1);
        let p = split_pages("page one\n\n<!-- pagebreak -->\n\npage two\n+++\npage three");
        assert_eq!(p.len(), 3);
        assert_eq!(p[0], "page one");
        assert_eq!(p[2], "page three");
        // no content at all still yields one (empty) page
        assert_eq!(split_pages("").len(), 1);
    }

    #[test]
    fn repeated_headings_get_distinct_ids() {
        let (_, toc) = markdown_to_html("## A\n## A", &mut HashSet::new(), &HashMap::new());
        assert_eq!((toc[0].id.as_str(), toc[1].id.as_str()), ("a", "a-2"));
    }

    #[test]
    fn highlighter_respects_the_language() {
        assert!(!highlight("rust", "#[derive(Debug)]").contains("tok-com"));
        assert!(!highlight("rust", "fn f<'a>(x: &'a u8) {}").contains("tok-str"));
        assert!(highlight("rust", "let c = 'x';").contains("tok-str"));
        assert!(highlight("python", "# hi").contains("tok-com"));
        assert!(highlight("diff", "+a\n-b\n").contains("tok-add"));
        assert_eq!(highlight("", "# <b>"), "# &lt;b&gt;");
    }

    #[test]
    fn file_prefix_sets_the_chapter_depth() {
        assert_eq!(chapter_level("index.md"), 1);
        assert_eq!(chapter_level("02-a.md"), 1);
        assert_eq!(chapter_level("02.1.3-a.md"), 3);
    }

    #[test]
    fn links_between_chapters_are_rewritten() {
        let links = HashMap::from([("02-b.md".to_string(), "/blog/projects/p/b".to_string())]);
        let (html, _) = markdown_to_html("[n](./02-b.md#x)", &mut HashSet::new(), &links);
        assert!(
            html.contains("href=\"/blog/projects/p/b#x\""),
            "got: {html}"
        );
    }
}
