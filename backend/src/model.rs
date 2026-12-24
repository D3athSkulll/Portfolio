//! Types mirroring `profile.json`. The backend does not reshape this data; it
//! validates that it parses and serves it straight to the frontend.

use serde::{Deserialize, Deserializer, Serialize};

/// Accept `"Backend"` or `["Backend", "Collaboration"]` and normalize to a Vec.
fn de_string_or_vec<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<String>, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum OneOrMany {
        One(String),
        Many(Vec<String>),
    }
    Ok(Option::<OneOrMany>::deserialize(d)?
        .map(|x| match x {
            OneOrMany::One(s) => vec![s],
            OneOrMany::Many(v) => v,
        })
        .unwrap_or_default())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(export, export_to = "profile.gen.ts"))]
pub struct Profile {
    pub meta: Meta,
    pub profile: Person,
    pub education: Vec<Education>,
    pub experience: Vec<Entry>,
    pub projects: Vec<Entry>,
    pub achievements: Vec<String>,
    pub positions: Vec<Position>,
    #[serde(default, rename = "testScores")]
    pub test_scores: Vec<Position>,
    #[serde(default)]
    pub likes: Vec<Position>,
    pub skills: Vec<SkillGroup>,
    #[serde(default)]
    pub designs: Vec<Design>,
    pub resume: Resume,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(export, export_to = "profile.gen.ts"))]
pub struct Meta {
    #[serde(rename = "siteTitle")]
    pub site_title: String,
    pub tagline: String,
    #[serde(rename = "footerCredit")]
    pub footer_credit: String,
    #[serde(rename = "visitorCountSeed")]
    pub visitor_count_seed: i32,
    #[serde(rename = "y2kCountdownTarget")]
    pub y2k_countdown_target: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(export, export_to = "profile.gen.ts"))]
pub struct Person {
    pub name: String,
    pub role: String,
    pub location: String,
    pub summary: String,
    pub contact: Vec<Link>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(export, export_to = "profile.gen.ts"))]
pub struct Link {
    #[serde(default)]
    pub label: Option<String>,
    pub href: String,
    pub icon: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(export, export_to = "profile.gen.ts"))]
pub struct Education {
    pub institution: String,
    pub degree: String,
    pub from: String,
    pub to: String,
    #[serde(default)]
    pub detail: Option<String>,
    #[serde(default)]
    pub bullets: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(export, export_to = "profile.gen.ts"))]
pub struct Entry {
    pub title: String,
    /// One or more category tags, e.g. "Systems" / "ML" / "Backend" / "Collaboration".
    /// Accepts a bare string or an array of strings in `profile.json`; always
    /// serialized back as an array.
    #[serde(default, rename = "type", deserialize_with = "de_string_or_vec")]
    #[cfg_attr(test, ts(type = "string | Array<string>"))]
    pub kind: Vec<String>,
    /// Free-form filter tags, e.g. "Open Source" / "ML" / "SDE" / "Intern".
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub subtitle: Option<String>,
    pub from: String,
    /// Omit for an ongoing role — the UI shows "Present".
    #[serde(default)]
    pub to: Option<String>,
    #[serde(default)]
    pub location: Option<String>,
    #[serde(default)]
    pub links: Vec<Link>,
    pub bullets: Vec<String>,
}

/// One result: a big value with a small label, e.g. 884 / "All India Rank".
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(export, export_to = "profile.gen.ts"))]
pub struct Score {
    pub value: String,
    pub label: String,
}

/// A position of responsibility. Either a plain one-liner or an entry with
/// extra bullet points shown in a dropdown.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(export, export_to = "profile.gen.ts"))]
pub enum Position {
    Detailed {
        title: String,
        /// "YYYY-MM", shown under the title.
        #[serde(default)]
        date: Option<String>,
        /// Shown large beside the title (used by `testScores`).
        #[serde(default)]
        scores: Vec<Score>,
        /// `**text**` is shown in bold.
        #[serde(default)]
        bullets: Vec<String>,
    },
    Simple(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(export, export_to = "profile.gen.ts"))]
pub struct SkillGroup {
    pub category: String,
    /// Role facets this group is relevant to, e.g. "ML" / "Systems" / "Backend" / "Cloud" / "SDE".
    #[serde(default)]
    pub roles: Vec<String>,
    pub items: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(export, export_to = "profile.gen.ts"))]
pub struct Design {
    pub title: String,
    #[serde(default)]
    pub kind: Option<String>,
    pub description: String,
    #[serde(default)]
    pub links: Vec<Link>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(export, export_to = "profile.gen.ts"))]
pub struct ResumeVariant {
    /// Short role key, e.g. "SDE" / "Embedded".
    pub role: String,
    pub label: String,
    pub href: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(export, export_to = "profile.gen.ts"))]
pub struct SourceLink {
    pub label: String,
    pub href: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[cfg_attr(test, ts(export, export_to = "profile.gen.ts"))]
pub struct Resume {
    pub downloads: Vec<ResumeVariant>,
    #[serde(default)]
    pub source_typ: Option<SourceLink>,
    pub source_ltx: Option<SourceLink>,
}

impl Profile {
    pub fn load(root: &std::path::Path) -> anyhow_lite::Result<Self> {
        let raw = std::fs::read_to_string(root.join("profile.json"))
            .map_err(|e| format!("read profile.json: {e}"))?;
        serde_json::from_str(&raw).map_err(|e| format!("parse profile.json: {e}").into())
    }
}

/// Tiny error alias so we avoid pulling in `anyhow` for one call site.
pub mod anyhow_lite {
    pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seed_profile_json_parses() {
        // repo root is the parent of `backend/` when tests run
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .to_path_buf();
        let p = Profile::load(&root).expect("profile.json must parse into the model");
        assert!(!p.profile.name.is_empty());
        assert!(!p.experience.is_empty());
        assert!(!p.skills.is_empty());
    }
}
