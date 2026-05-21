// post_process.rs — Restore English technical terms that Whisper transliterated
// or translated into Thai (opt-spec §4.2).
//
// Whisper sometimes renders "deploy" as "ดีพลอย" (transliteration) or "นำไปใช้"
// (semantic translation). For IT meetings this loses the technical signal —
// keywords, search, and summaries all degrade. This corrector restores them.

use std::collections::HashMap;

pub struct CodeSwitchCorrector {
    corrections: HashMap<&'static str, &'static str>,
}

impl Default for CodeSwitchCorrector {
    fn default() -> Self {
        Self::new()
    }
}

impl CodeSwitchCorrector {
    pub fn new() -> Self {
        let mut c: HashMap<&'static str, &'static str> = HashMap::new();
        // Transliterations of common IT vocab.
        c.insert("ดีพลอย", "deploy");
        c.insert("เซิร์ฟเวอร์", "server");
        c.insert("เดต้าเบส", "database");
        c.insert("เคช", "cache");
        c.insert("เรดิส", "Redis");
        c.insert("ไปป์ไลน์", "pipeline");
        c.insert("คอมมิท", "commit");
        c.insert("เมิร์จ", "merge");
        c.insert("บรานช์", "branch");
        c.insert("เอพีไอ", "API");
        c.insert("คลาวด์", "cloud");
        c.insert("ด็อกเกอร์", "Docker");
        c.insert("คูเบอร์เนตีส", "Kubernetes");
        c.insert("ไมโครเซอร์วิส", "microservice");
        c.insert("เอ็นด์พอยท์", "endpoint");
        // Semantic translations — restore EN form for IT keyword extraction.
        c.insert("นำไปใช้", "deploy");
        c.insert("ฐานข้อมูล", "database");
        c.insert("หน่วยความจำชั่วคราว", "cache");
        Self { corrections: c }
    }

    /// Apply all corrections to `text`. Returns a new String.
    /// Replacement is naive (substring); callers should not pre-segment.
    pub fn correct(&self, text: &str) -> String {
        let mut result = text.to_string();
        for (thai, en) in &self.corrections {
            if result.contains(thai) {
                result = result.replace(thai, en);
            }
        }
        result
    }

    /// Number of registered corrections — useful for tests + diagnostics.
    pub fn len(&self) -> usize {
        self.corrections.len()
    }

    pub fn is_empty(&self) -> bool {
        self.corrections.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn corrects_transliteration() {
        let c = CodeSwitchCorrector::new();
        let out = c.correct("ทีมจะ ดีพลอย เซิร์ฟเวอร์ ใหม่");
        assert_eq!(out, "ทีมจะ deploy server ใหม่");
    }

    #[test]
    fn corrects_semantic_translation() {
        let c = CodeSwitchCorrector::new();
        let out = c.correct("เราจะ นำไปใช้ ระบบใหม่");
        assert_eq!(out, "เราจะ deploy ระบบใหม่");
    }

    #[test]
    fn untouched_when_no_match() {
        let c = CodeSwitchCorrector::new();
        let input = "ประโยคปกติไม่มีคำเทคนิค";
        assert_eq!(c.correct(input), input);
    }

    #[test]
    fn handles_multiple_replacements() {
        let c = CodeSwitchCorrector::new();
        let out = c.correct("ดีพลอย ดีพลอย เซิร์ฟเวอร์");
        assert_eq!(out, "deploy deploy server");
    }

    #[test]
    fn not_empty() {
        let c = CodeSwitchCorrector::new();
        assert!(!c.is_empty());
        assert!(c.len() >= 10);
    }
}
