const I18N = {
  en: {
    tagline: "Smart School Management & Intervention Assistant",
    hero_title: "One Smart System for Every School Workflow & Early Student Support.",
    hero_desc:
      "Unifying Attendance, Timetable, Teacher Substitution, Parent Communication, AI Student Intervention, and Resource Management — always preserving teacher and admin approval.",
    login_heading: "Sign in to OneDesk Schools",
    login_sub: "Select a role demo account or enter credentials below.",
    nav_dashboard: "Dashboard",
    nav_students: "Students",
    nav_teachers: "Teachers",
    nav_attendance: "Attendance",
    nav_timetable: "Timetable",
    nav_substitution: "Substitution AI",
    nav_interventions: "AI Intervention",
    nav_messages: "Parent Messages",
    nav_resources: "Resources",
    nav_reports: "Reports",
    nav_assistant: "AI Chat Assistant",
    nav_guide: "Problem & Demo Guide",
    hitl_note: "Human-in-the-Loop Active: AI suggests, Teachers & Admins approve.",
  },
  kn: {
    tagline: "ಸ್ಮಾರ್ಟ್ ಶಾಲಾ ನಿರ್ವಹಣೆ ಮತ್ತು ವಿದ್ಯಾರ್ಥಿ ಬೆಂಬಲ ಸಹಾಯಕ",
    hero_title: "ಶಾಲೆಯ ಎಲ್ಲಾ ಕೆಲಸಗಳಿಗೆ ಒಂದೇ ಸ್ಮಾರ್ಟ್ ವ್ಯವಸ್ಥೆ ಮತ್ತು ಮುಂಚಿತ ವಿದ್ಯಾರ್ಥಿ ಬೆಂಬಲ.",
    hero_desc:
      "ಹಾಜರಾತಿ, ಟೈಮ್‌ಟೇಬಲ್, ಪರ್ಯಾಯ ಶಿಕ್ಷಕರು, ಪೋಷಕರ ಸಂವಹನ, AI ವಿದ್ಯಾರ್ಥಿ ಬೆಂಬಲ ಮತ್ತು ಸಂಪನ್ಮೂಲ ನಿರ್ವಹಣೆ — ಶಿಕ್ಷಕರು ಮತ್ತು ಆಡಳಿತ ಮಂಡಳಿಯ ಅನುಮೋದನೆಯೊಂದಿಗೆ.",
    login_heading: "OneDesk Schools ಗೆ ಲಾಗಿನ್ ಆಗಿ",
    login_sub: "ಡೆಮೊ ಖಾತೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ನಿಮ್ಮ ವಿವರಗಳನ್ನು ನಮೂದಿಸಿ.",
    nav_dashboard: "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
    nav_students: "ವಿದ್ಯಾರ್ಥಿಗಳು",
    nav_teachers: "ಶಿಕ್ಷಕರು",
    nav_attendance: "ದೈನಂದಿನ ಹಾಜರಾತಿ",
    nav_timetable: "ಟೈಮ್‌ಟೇಬಲ್",
    nav_substitution: "ಪರ್ಯಾಯ ಶಿಕ್ಷಕರು AI",
    nav_interventions: "AI ವಿದ್ಯಾರ್ಥಿ ಬೆಂಬಲ",
    nav_messages: "ಪೋಷಕರ ಸಂದೇಶಗಳು",
    nav_resources: "ಸಂಪನ್ಮೂಲಗಳು",
    nav_reports: "ವರದಿಗಳು",
    nav_assistant: "AI ಚಾಟ್ ಸಹಾಯಕ",
    nav_guide: "ಸಮಸ್ಯೆ ಮತ್ತು ಡೆಮೊ ಮಾರ್ಗದರ್ಶಿ",
    hitl_note: "Human-in-the-Loop: AI ಸಲಹೆ ನೀಡುತ್ತದೆ, ಶಿಕ್ಷಕರು ಮತ್ತು Admin ಅನುಮೋದಿಸುತ್ತಾರೆ.",
  },
};

let currentLang = "en";

function t(key) {
  return (I18N[currentLang] && I18N[currentLang][key]) || I18N.en[key] || key;
}

function applyTranslations() {
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    el.textContent = t(key);
  });
  document.querySelectorAll(".lang-label").forEach((el) => {
    el.textContent = currentLang === "en" ? "ಕನ್ನಡ" : "English";
  });
}

function toggleLanguage(onDone) {
  currentLang = currentLang === "en" ? "kn" : "en";
  applyTranslations();
  if (typeof onDone === "function") onDone();
}
