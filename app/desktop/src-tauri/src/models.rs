// models.rs — Domain-aware Whisper initial prompt (opt-spec §4.1).
//
// A well-tuned initial_prompt reduces WER 20-30% for domain-specific content.
// Whisper uses the prompt to bias decoding toward expected vocabulary —
// IT meetings carry many EN technical terms inside Thai sentences.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MeetingDomain {
    Technology,
    Medical,
    Legal,
    Finance,
    General,
}

impl Default for MeetingDomain {
    fn default() -> Self {
        MeetingDomain::Technology
    }
}

/// Build a Whisper initial_prompt for the given domain.
/// Returned strings are 'static — safe to pass to Whisper without copying.
pub fn build_initial_prompt(domain: MeetingDomain) -> &'static str {
    match domain {
        MeetingDomain::Technology => {
            "การประชุมด้านเทคโนโลยี มีคำศัพท์ภาษาอังกฤษ เช่น \
             deploy server API database cloud Docker Kubernetes \
             pipeline staging production branch merge commit \
             microservice Redis cache endpoint SLA latency"
        }
        MeetingDomain::Medical => {
            "การประชุมทางการแพทย์ มีคำศัพท์ภาษาอังกฤษ เช่น \
             patient diagnosis treatment protocol clinical trial \
             medication dosage symptom MRI CT scan"
        }
        MeetingDomain::Legal => {
            "การประชุมด้านกฎหมาย มีคำศัพท์ภาษาอังกฤษ เช่น \
             contract clause jurisdiction litigation compliance \
             arbitration plaintiff defendant precedent regulation"
        }
        MeetingDomain::Finance => {
            "การประชุมด้านการเงิน มีคำศัพท์ภาษาอังกฤษ เช่น \
             revenue profit margin KPI ROI budget forecast \
             quarterly earnings stakeholder dividend portfolio"
        }
        MeetingDomain::General => {
            "การประชุม มีคำภาษาไทยและอังกฤษปนกัน \
             คงคำทับศัพท์ภาษาอังกฤษไว้ตามเดิม"
        }
    }
}

/// Whisper transcription tunables (opt-spec §4.1).
/// Caller applies these when constructing WhisperFullParams.
#[derive(Debug, Clone, Copy)]
pub struct ThaiTranscriptionTuning {
    pub no_speech_thold: f32,
    pub logprob_thold: f32,
    pub temperature: f32,
    pub temperature_inc: f32,
    pub max_initial_ts: f32,
}

impl Default for ThaiTranscriptionTuning {
    fn default() -> Self {
        Self {
            no_speech_thold: 0.55,   // lowered from 0.6 — catches quieter speech
            logprob_thold: -1.0,
            temperature: 0.0,         // greedy first pass for accuracy
            temperature_inc: 0.2,     // fallback if greedy fails
            max_initial_ts: 1.0,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_domain_is_technology() {
        assert_eq!(MeetingDomain::default(), MeetingDomain::Technology);
    }

    #[test]
    fn all_domains_have_thai_intro() {
        for d in [
            MeetingDomain::Technology,
            MeetingDomain::Medical,
            MeetingDomain::Legal,
            MeetingDomain::Finance,
            MeetingDomain::General,
        ] {
            let p = build_initial_prompt(d);
            assert!(p.contains("ประชุม"), "domain {d:?} missing Thai intro");
        }
    }

    #[test]
    fn tech_prompt_contains_key_en_terms() {
        let p = build_initial_prompt(MeetingDomain::Technology);
        for term in ["deploy", "API", "database", "Kubernetes"] {
            assert!(p.contains(term), "tech prompt missing '{term}'");
        }
    }

    #[test]
    fn thai_tuning_defaults() {
        let t = ThaiTranscriptionTuning::default();
        assert_eq!(t.no_speech_thold, 0.55);
        assert_eq!(t.temperature, 0.0);
    }
}
