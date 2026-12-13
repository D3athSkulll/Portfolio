//! Build-time static blog generator.
//!
//! Scans `content/blog/{articles,projects}/*/index.md`, renders each post,
//! copies its images into `frontend/public/blog-assets/<slug>/`, and writes:
//!   .gen/blog-index.json         — array of IndexEntry (newest first)
//!   .gen/blog/<slug>.json        — full Post
//!
//! Pass `--dev` to include drafts. `BLOG_GEN_DIR` and `BLOG_ASSETS_DIR` move
//! the output elsewhere, which the writing studio uses for its preview.

use portfolio_backend::blog::{render_post, IndexEntry, Kind};
use portfolio_backend::{blog_assets_dir, content_root, gen_dir};
use std::collections::HashSet;

fn main() {
    let include_drafts = std::env::args().any(|a| a == "--dev");
    if let Err(e) = run(include_drafts) {
        eprintln!("bloggen: {e}");
        std::process::exit(1);
    }
}

fn run(include_drafts: bool) -> portfolio_backend::blog::Result<()> {
    let root = content_root();
    let blog_dir = root.join("content").join("blog");
    let elsewhere = |name| std::env::var_os(name).map(std::path::PathBuf::from);
    let gen = elsewhere("BLOG_GEN_DIR").unwrap_or_else(|| gen_dir(&root));
    let assets = elsewhere("BLOG_ASSETS_DIR").unwrap_or_else(|| blog_assets_dir(&root));

    std::fs::create_dir_all(gen.join("blog"))?;
    std::fs::create_dir_all(&assets)?;

    let mut index: Vec<IndexEntry> = Vec::new();
    let mut slugs = HashSet::new();
    for (folder, kind) in [("articles", Kind::Article), ("projects", Kind::Project)] {
        let mut dirs: Vec<_> = std::fs::read_dir(blog_dir.join(folder))
            .map(|rd| {
                rd.filter_map(|e| e.ok())
                    .map(|e| e.path())
                    .filter(|p| p.join("index.md").is_file())
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        dirs.sort();

        for dir in &dirs {
            let post = render_post(dir, &assets, kind)?;
            let fm = &post.front_matter;
            if fm.draft && !include_drafts {
                // a draft's pictures must not be published either
                let _ = std::fs::remove_dir_all(assets.join(&fm.slug));
                println!("skip (draft): {}", fm.slug);
                continue;
            }
            if !slugs.insert(fm.slug.clone()) {
                return Err(format!("duplicate slug: {}", fm.slug).into());
            }
            index.push(IndexEntry {
                title: fm.title.clone(),
                date: fm.date.clone(),
                slug: fm.slug.clone(),
                summary: fm.summary.clone(),
                tags: fm.tags.clone(),
                cover: fm.cover.clone(),
                kind,
                chapter_count: post.chapters.len() as u32,
            });
            std::fs::write(
                gen.join("blog").join(format!("{}.json", fm.slug)),
                serde_json::to_vec_pretty(&post)?,
            )?;
            println!("rendered: {folder}/{}", fm.slug);
        }
    }

    // Drop JSON left behind by deleted, renamed or unpublished posts.
    for entry in std::fs::read_dir(gen.join("blog"))?.filter_map(|e| e.ok()) {
        let path = entry.path();
        let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("");
        if path.extension().is_some_and(|x| x == "json") && !slugs.contains(stem) {
            std::fs::remove_file(&path)?;
        }
    }

    // ...and the images of posts that are gone.
    for entry in std::fs::read_dir(&assets)?.filter_map(|e| e.ok()) {
        let name = entry.file_name().to_string_lossy().to_string();
        if entry.path().is_dir() && !slugs.contains(&name) {
            std::fs::remove_dir_all(entry.path())?;
        }
    }

    index.sort_by(|a, b| b.date.cmp(&a.date));
    std::fs::write(
        gen.join("blog-index.json"),
        serde_json::to_vec_pretty(&index)?,
    )?;
    println!("wrote {} post(s) to {}", index.len(), gen.display());
    Ok(())
}
