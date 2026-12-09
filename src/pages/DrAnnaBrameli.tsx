import { CLINIC } from "@/data/clinic";
import { CLINIC_POSTAL_ADDRESS, CLINIC_OPENING_HOURS, CLINIC_SERVICES, CLINIC_SERVICES_TEXT } from "@/data/clinic";
import { Helmet } from "react-helmet-async";
import { motion } from "framer-motion";
import { ResearchPublicationsSection, ExpertAuthorityCard } from "@/components/ExpertAuthority";
import { 
  GraduationCap, 
  Award, 
  Stethoscope,
  BookOpen,
  Users,
  Phone,
  MapPin,
  FileText,
  Baby,
  Pill,
  TestTube,
  Heart,
  Shield,
  MessageCircle,
  ChevronDown,
  ExternalLink,
  Mail,
  Navigation
} from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import drAnnaImage from "@/assets/dr-anna-brameli.jpeg";

const physicianSchema = {
  "@context": "https://schema.org",
  "@type": ["Physician", "Person"],
  "@id": "https://ihaveallergy.com/dr-anna-brameli#physician",
  name: "ד״ר אנה ברמלי",
  alternateName: "Dr. Anna Brameli",
  description: "ד״ר אנה ברמלי היא רופאת אלרגיה ואלרגולוגית בקליניקה פרטית בישראל. מומחית באבחון וטיפול באלרגיות מזון ועונתיות, בדיקות IgE ואימונותרפיה.",
  medicalSpecialty: [{ "@type": "MedicalSpecialty", name: "Allergy and Immunology" }, "https://schema.org/Pediatric"],
  url: "https://ihaveallergy.com/dr-anna-brameli",
  telephone: CLINIC.phoneE164,
  address: CLINIC_POSTAL_ADDRESS,
  openingHoursSpecification: CLINIC_OPENING_HOURS,
  image: "https://ihaveallergy.com/og-logo.png?v=6",
  sameAs: [
    "https://medicine.vumc.org/department-directory/Anna-Brameli",
    "https://orcid.org/0009-0005-6489-6525",
  ],
  worksFor: [
    {
      "@type": "MedicalOrganization",
      name: "מרכז שניידר לרפואת ילדים בישראל",
      url: "https://www.schneider.org.il/?ArticleID=2506&CategoryID=839",
    },
    {
      "@type": "MedicalOrganization",
      name: "שירותי בריאות כללית",
      url: "https://www.clalit.co.il/he/sefersherut/pages/doctordetails.aspx?edeptcode=45110&eservicecode=40&employeeid=F5893D4582BB72AB8A01880F37BD79D6",
    },
  ],
  knowsLanguage: ["he", "en"],
  availableService: CLINIC_SERVICES.map(name => ({ "@type": "MedicalProcedure", name }))
};

const localBusinessSchema = {
  "@context": "https://schema.org",
  "@type": "MedicalBusiness",
  name: "קליניקת ד״ר אנה ברמלי - אלרגיה ואימונולוגיה",
  url: "https://ihaveallergy.com",
  telephone: CLINIC.phoneE164,
  address: CLINIC_POSTAL_ADDRESS,
  openingHoursSpecification: CLINIC_OPENING_HOURS,
};

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: [
    {
      "@type": "Question",
      name: "מתי כדאי לפנות לרופא אלרגיה?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "כאשר תסמינים חוזרים (עקיצות, פריחות, נשימה צפופה), תגובות לאחר מזון/תרופות או בילדים עם בעיות עור/נשימה."
      }
    },
    {
      "@type": "Question",
      name: "אילו בדיקות מבוצעות בקליניקה הפרטית?",
      acceptedAnswer: {
        "@type": "Answer",
        text: CLINIC_SERVICES_TEXT
      }
    },
    {
      "@type": "Question",
      name: "מה ההבדל בין טיפול פרטי לציבורי?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "ההבדלים עשויים להיות בזמינות, בהסדרי התשלום, במקום ביצוע הבדיקות ובהמשך המעקב. מומלץ לברר מראש מה כולל כל ביקור."
      }
    },
    {
      "@type": "Question",
      name: "האם מטופלים ילדים מקבלים טיפול בקליניקה?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "כן - יש ניסיון רב בטיפול אלרגיות מזון ואטופיק דרמטיטיס אצל תינוקות וילדים."
      }
    },
    {
      "@type": "Question",
      name: "איך מתבצעת אימונותרפיה ומה מתאים לה?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "מתן חשיפה מבוקרת לאלרגנים (תלוי בסוג האלרגן ובאבחון), מתאים למטופלים עם ריניטיס אלרגי או אלרגיה לאבקנים/קרדית אבק הבית לפי הערכת מומחה."
      }
    },
    {
      "@type": "Question",
      name: "איך עובדת בדיקת עור לאלרגיה (Prick test)?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "בבדיקת עור מניחים טיפות של תמציות אלרגנים על העור ומבצעים דקירה עדינה. תגובה מקומית (אודם, נפיחות) תוך 15-20 דקות מעידה על רגישות לאלרגן הנבדק."
      }
    },
    {
      "@type": "Question",
      name: "מה ההבדל בין בדיקת דם IgE לבדיקת עור?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "בדיקת עור נותנת תוצאה מיידית במרפאה, בעוד בדיקת דם מודדת נוגדנים ספציפיים ומתאימה כשלא ניתן לבצע בדיקת עור."
      }
    },
    {
      "@type": "Question",
      name: "כמה זמן לוקח לקבל תוצאות בדיקות אלרגיה?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "בדיקות עור - תוצאה תוך 15-20 דקות. בדיקות דם - בדרך כלל 3-7 ימי עבודה בהתאם למעבדה."
      }
    },
    {
      "@type": "Question",
      name: "האם בדיקות אלרגיה בטוחות לתינוקות וילדים?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "כן, בדיקות אלרגיה בטוחות לכל הגילאים. ד\"ר אנה ברמלי מתאימה את סוג הבדיקה ומספר האלרגנים הנבדקים לגיל הילד ולסיפור הקליני."
      }
    },
    {
      "@type": "Question",
      name: "האם צריך להפסיק תרופות לפני בדיקות אלרגיה?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "בחלק מהמקרים כן. אנטיהיסטמינים עלולים להשפיע על תוצאות בדיקות עור ויש להפסיקם מראש. בקליניקה ד\"ר ברמלי תנחה אתכם לגבי הכנה מתאימה."
      }
    },
    {
      "@type": "Question",
      name: "מה העלות של בדיקות אלרגיה פרטיות בישראל?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "העלות משתנה בהתאם לסוג הבדיקות והיקפן. מומלץ לפנות לקליניקה לקבלת הצעת מחיר מותאמת."
      }
    },
    {
      "@type": "Question",
      name: "מתי מומלץ לבצע בדיקות אלרגיה במסגרת פרטית?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "מסלול פרטי עשוי להתאים כאשר רוצים לבחור את הרופא או לקבל הסבר ומעקב במסגרת מסוימת. הזמינות ומה שכלול בביקור משתנים ויש לברר אותם מראש."
      }
    }
  ]
};

const allergyTestFaqs = [
  {
    question: "איך עובדת בדיקת עור לאלרגיה (Prick test)?",
    answer: "בבדיקת עור מניחים טיפות של תמציות אלרגנים על העור ומבצעים דקירה עדינה. תגובה מקומית (אודם, נפיחות) תוך 15-20 דקות מעידה על רגישות לאלרגן הנבדק."
  },
  {
    question: "מה ההבדל בין בדיקת דם IgE לבדיקת עור?",
    answer: "בדיקת עור נותנת תוצאה מיידית במרפאה, בעוד בדיקת דם מודדת נוגדנים ספציפיים ומתאימה כשלא ניתן לבצע בדיקת עור (למשל, בעת נטילת תרופות מסוימות או במצבי עור מסוימים)."
  },
  {
    question: "כמה זמן לוקח לקבל תוצאות בדיקות אלרגיה?",
    answer: "בדיקות עור - תוצאה תוך 15-20 דקות. בדיקות דם - בדרך כלל 3-7 ימי עבודה בהתאם למעבדה."
  },
  {
    question: "האם בדיקות אלרגיה בטוחות לתינוקות וילדים?",
    answer: "כן, בדיקות אלרגיה בטוחות לכל הגילאים. ד\"ר אנה ברמלי מתאימה את סוג הבדיקה ומספר האלרגנים הנבדקים לגיל הילד ולסיפור הקליני."
  },
  {
    question: "האם צריך להפסיק תרופות לפני בדיקות אלרגיה?",
    answer: "בחלק מהמקרים כן. אנטיהיסטמינים עלולים להשפיע על תוצאות בדיקות עור ויש להפסיקם מראש. בקליניקה ד\"ר ברמלי תנחה אתכם לגבי הכנה מתאימה."
  },
  {
    question: "מה העלות של בדיקות אלרגיה פרטיות בישראל?",
    answer: "העלות משתנה בהתאם לסוג הבדיקות והיקפן. מומלץ לפנות לקליניקה לקבלת הצעת מחיר מותאמת."
  },
  {
    question: "מתי מומלץ לבצע בדיקות אלרגיה במסגרת פרטית?",
    answer: "מסלול פרטי עשוי להתאים כאשר רוצים לבחור את הרופא או לקבל הסבר ומעקב במסגרת מסוימת. הזמינות ומה שכלול בביקור משתנים ויש לברר אותם מראש."
  }
];

const education = [
  {
    period: "2024-2025",
    title: "תת-התמחות במחלות זיהומיות ילדים",
    institution: "Vanderbilt University Medical Center, Nashville, TN"
  },
  {
    period: "2022-2024",
    title: "תת-התמחות באלרגיה ואימונולוגיה",
    institution: "Vanderbilt University Medical Center, Nashville, TN"
  },
  {
    period: "2020-2022",
    title: "רופאה בכירה במכון לאלרגיה ואימונולוגיה קלינית",
    institution: "מרכז שניידר לרפואת ילדים, פתח תקווה"
  },
  {
    period: "2015-2020",
    title: "התמחות ברפואת ילדים",
    institution: "מרכז שניידר לרפואת ילדים, פתח תקווה"
  },
  {
    period: "2006-2013",
    title: "לימודי רפואה M.D.",
    institution: "אוניברסיטת בן גוריון בנגב, הפקולטה למדעי הבריאות"
  },
];

const services = {
  diagnosis: [
    { icon: TestTube, title: "בדיקות דם IgE", desc: "בדיקות דם לאימונוגלובולין E לאבחון אלרגיות" },
    { icon: Stethoscope, title: "בדיקות עור (Skin Prick)", desc: "בדיקות נקודתיות לזיהוי אלרגנים ספציפיים" },
    { icon: FileText, title: "בדיקות אתגר למזון", desc: "בדיקות רגישות למזון בסביבה מבוקרת" },
  ],
  treatments: [
    { icon: Pill, title: "טיפול תרופתי מותאם", desc: "התאמה אישית של תרופות לפי סוג האלרגיה" },
    { icon: Shield, title: "אימונותרפיה", desc: "טיפולי סבילות להפחתת רגישות לאלרגנים" },
    { icon: Heart, title: "תכניות לטיפול באסתמה", desc: "ניהול וטיפול באסתמה אלרגית" },
  ],
  populations: [
    { icon: Baby, title: "ילדים ותינוקות", desc: "טיפול באלרגיות מזון ואטופיק דרמטיטיס" },
    { icon: Users, title: "מבוגרים", desc: "אלרגיות מקצועיות ותרופתיות" },
    { icon: Stethoscope, title: "מחלות רקע", desc: "מטופלים עם אסתמה ומצבים כרוניים" },
  ]
};

const faqs = [
  {
    question: "מתי כדאי לפנות לרופא אלרגיה?",
    answer: "כאשר תסמינים חוזרים (עקיצות, פריחות, נשימה צפופה), תגובות לאחר מזון/תרופות או בילדים עם בעיות עור/נשימה - מומלץ לאבחן מוקדם."
  },
  {
    question: "אילו בדיקות מבוצעות בקליניקה הפרטית?",
    answer: CLINIC_SERVICES_TEXT
  },
  {
    question: "מה ההבדל בין טיפול פרטי לציבורי?",
    answer: "ההבדלים עשויים להיות בזמינות, בהסדרי התשלום, במקום ביצוע הבדיקות ובהמשך המעקב. מומלץ לברר מראש מה כולל כל ביקור."
  },
  {
    question: "האם מטופלים ילדים מקבלים טיפול בקליניקה?",
    answer: "כן - יש ניסיון רב בטיפול אלרגיות מזון ואטופיק דרמטיטיס אצל תינוקות וילדים."
  },
  {
    question: "איך מתבצעת אימונותרפיה ומה מתאים לה?",
    answer: "מתן חשיפה מבוקרת לאלרגנים (תלוי בסוג האלרגן ובאבחון), מתאים למטופלים עם ריניטיס אלרגי או אלרגיה לאבקנים/קרדית אבק הבית לפי הערכת מומחה."
  }
];

const internalResources = [
  { title: "בדיקות אלרגיה לילדים - סוגי בדיקות והכנה", href: "/guides/בדיקות-אלרגיה-ילדים-ישראל" },
  { title: "בדיקת אלרגיה פרטית או בקופה - מה חשוב לבדוק", href: "/knowledge/בדיקות-אלרגיה-פרטי-או-קופה" },
  { title: "אלרגולוג ילדים בהוד השרון - מידע למשפחות באזור", href: "/blog/אלרגולוג-ילדים-הרצליה-הוד-השרון" },
  { title: "אלרגיות עונתיות - אבחון וטיפול", href: "/services#seasonal-allergy" },
];

const DrAnnaBrameli = () => {
  return (
    <>

        <Helmet>
          <title>אלרגולוגית פרטית בהוד השרון | ד״ר אנה ברמלי</title>
          <meta 
            name="description" 
            content="אלרגולוגית פרטית לילדים ולמבוגרים בהוד השרון: ד״ר אנה ברמלי, מומחית לאלרגיה ואימונולוגיה ורופאת ילדים. אבחון, בדיקות והכוונה טיפולית."
          />
          <meta name="keywords" content="ד״ר אנה ברמלי, אלרגיה, אלרגולוג, קליניקה פרטית, בדיקות אלרגיה, אימונותרפיה, אלרגיות מזון, אסתמה" />
          <link rel="canonical" href="https://ihaveallergy.com/dr-anna-brameli" />
          <meta property="og:type" content="profile" />
          <meta property="og:url" content="https://ihaveallergy.com/dr-anna-brameli" />
          <meta property="og:title" content="אלרגולוגית פרטית בהוד השרון | ד״ר אנה ברמלי" />
          <meta property="og:description" content="היכרות עם ד״ר אנה ברמלי, מומחית לאלרגיה ואימונולוגיה ורופאת ילדים, והגישה לבירור ולטיפול בקליניקה בהוד השרון." />
          <meta property="og:image" content="https://ihaveallergy.com/og-logo.png?v=6" />
          <meta name="twitter:card" content="summary_large_image" />
          <meta name="twitter:title" content="אלרגולוגית פרטית בהוד השרון | ד״ר אנה ברמלי" />
          <meta name="twitter:description" content="רקע מקצועי, תחומי מומחיות והגישה לבירור אלרגולוגי אצל ד״ר אנה ברמלי." />
          <meta name="twitter:image" content="https://ihaveallergy.com/og-logo.png?v=6" />
          <script type="application/ld+json">{JSON.stringify(physicianSchema)}</script>
          <script type="application/ld+json">{JSON.stringify(localBusinessSchema)}</script>
          <script type="application/ld+json">{JSON.stringify(faqSchema)}</script>
        </Helmet>

        {/* Hero Section with H1 */}
        <section className="gradient-hero py-16 md:py-24">
          <div className="container-medical">
            <div className="grid lg:grid-cols-2 gap-12 items-center">
              <motion.div
                initial={false}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.6 }}
              >
                <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold text-foreground mb-6 leading-tight">
                  ד״ר אנה ברמלי
                  <span className="block text-primary mt-2 text-xl md:text-2xl font-medium">
                    אלרגולוגית פרטית לילדים ולמבוגרים בהוד השרון
                  </span>
                </h1>
                
                {/* Opening Paragraph */}
                <div className="space-y-4 text-lg text-muted-foreground leading-relaxed">
                  <p>
                    ד״ר אנה ברמלי, מומחית לאלרגיה ואימונולוגיה קלינית ולרפואת ילדים, מקבלת במרפאה הפרטית בהוד השרון.
                  </p>
                  <div>
                    <h2 className="font-semibold text-foreground">ייעוץ אלרגיה לתינוקות ולילדים</h2>
                    <p>אפשר לפנות לבירור תגובה למזון או לתרופה, לטיפול באטופיק דרמטיטיס ולהערכת אסתמה אלרגית. בייעוץ תעברו עם ד״ר ברמלי על התגובה שחווה הילד ותבררו אילו בדיקות מתאימות לו.</p>
                    <a href="https://www.schneider.org.il/?ArticleID=6211&CategoryID=1003" className="text-primary underline underline-offset-4">פריחה בזמן מוקסיפן? ההסבר של ד״ר ברמלי באתר שניידר</a>
                  </div>
                  <div>
                    <h2 className="font-semibold text-foreground">ייעוץ אלרגיה למבוגרים</h2>
                    <p>ד״ר ברמלי מבררת חשד לאלרגיה לתרופות ותגובות הקשורות לחשיפה בעבודה. אפשר לפנות גם בשל נזלת אלרגית, אסתמה אלרגית או אורטיקריה (סרפדת). הבירור וההמלצה להמשך מותאמים לתסמינים ולנסיבות שבהן הופיעו.</p>
                    <Link to="/services" className="text-primary underline underline-offset-4">בדיקות ושירותים במרפאה</Link>
                  </div>
                </div>

                {/* At-a-glance fact strip - optimized for AI Overview extraction */}
                <dl className="mt-8 grid grid-cols-2 md:grid-cols-4 gap-4 p-5 rounded-2xl bg-accent/40 border border-border/60">
                  <div>
                    <dt className="text-xs text-muted-foreground">התמחויות</dt>
                    <dd className="text-sm font-semibold text-foreground mt-1">אלרגיה, אימונולוגיה, רפואת ילדים</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">הכשרה</dt>
                    <dd className="text-sm font-semibold text-foreground mt-1">שניידר + Vanderbilt (ארה״ב)</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">מטופלים</dt>
                    <dd className="text-sm font-semibold text-foreground mt-1">תינוקות, ילדים ומבוגרים</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">מיקום</dt>
                    <dd className="text-sm font-semibold text-foreground mt-1">הוד השרון</dd>
                  </div>
                </dl>

                <div className="mt-8 flex flex-col sm:flex-row gap-4">
                  <Button variant="default" size="lg" className="shadow-teal" asChild>
                    <Link to="/book">
                      <Phone className="w-5 h-5 ml-2" />
                      קביעת תור פרטי
                    </Link>
                  </Button>
                </div>

              </motion.div>

              <motion.div
                initial={{ opacity: 0, x: 30 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.6, delay: 0.2 }}
                className="flex justify-center"
              >
                <div className="relative">
                  <div className="absolute inset-0 gradient-teal rounded-3xl transform -rotate-3 opacity-20" />
                  <img
                    src={drAnnaImage}
                    alt="ד״ר אנה ברמלי - רופאת אלרגיה ואימונולוגיה"
                    className="relative w-80 h-80 md:w-96 md:h-96 object-cover rounded-3xl shadow-xl"
                  />
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* מסגרות פעילות מקצועית */}
        <section className="py-16 md:py-20 bg-background">
          <div className="container-medical">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="max-w-5xl mx-auto"
            >
              <div className="text-center mb-10">
                <h2 className="text-2xl md:text-3xl font-bold text-foreground mb-4">
                  מסגרות הפעילות של ד״ר אנה ברמלי
                </h2>
                <p className="text-muted-foreground leading-relaxed max-w-3xl mx-auto">
                  ד״ר ברמלי פועלת בשלוש מסגרות נפרדות. פרטי ההתקשרות וקביעת התורים משתנים בין המסגרות ומופיעים באתר הגוף המתאים.
                </p>
              </div>

              <div className="grid md:grid-cols-3 gap-6">
                <article className="bg-card rounded-xl p-6 border border-border">
                  <MapPin className="w-7 h-7 text-primary mb-4" />
                  <h3 className="text-lg font-bold text-foreground mb-3">הקליניקה הפרטית בהוד השרון</h3>
                  <p className="text-muted-foreground leading-relaxed">
                    ייעוץ ובירור אלרגולוגי לילדים ולמבוגרים במסגרת הקליניקה הפרטית של ד״ר ברמלי.
                  </p>
                  <Link to="/contact" className="text-primary hover:underline inline-flex items-center gap-1.5 mt-4 font-medium">
                    פרטי הקליניקה ויצירת קשר
                  </Link>
                </article>

                <article className="bg-card rounded-xl p-6 border border-border">
                  <Stethoscope className="w-7 h-7 text-primary mb-4" />
                  <h3 className="text-lg font-bold text-foreground mb-3">מרכז שניידר לרפואת ילדים</h3>
                  <p className="text-muted-foreground leading-relaxed">
                    רופאה בכירה במכון לאלרגיה ואימונולוגיה במרכז שניידר לרפואת ילדים.
                  </p>
                  <a href="https://www.schneider.org.il/?ArticleID=2506&CategoryID=839" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline inline-flex items-center gap-1.5 mt-4 font-medium">
                    אימות באתר שניידר <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </article>

                <article className="bg-card rounded-xl p-6 border border-border">
                  <Users className="w-7 h-7 text-primary mb-4" />
                  <h3 className="text-lg font-bold text-foreground mb-3">כללית - מרפאת שמאי באלעד</h3>
                  <p className="text-muted-foreground leading-relaxed">
                    במסגרת שירותי בריאות כללית, ד״ר ברמלי רשומה כרופאת ילדים במרפאת שמאי - רופאים עצמאיים באלעד.
                  </p>
                  <a href="https://www.clalit.co.il/he/sefersherut/pages/doctordetails.aspx?edeptcode=45110&eservicecode=40&employeeid=F5893D4582BB72AB8A01880F37BD79D6" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline inline-flex items-center gap-1.5 mt-4 font-medium">
                    אימות באתר כללית <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </article>
              </div>
            </motion.div>
          </div>
        </section>

        {/* H2 - מי היא ד״ר אנה ברמלי */}
        <section className="py-16 md:py-24 bg-card">
          <div className="container-medical">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-center mb-12"
            >
              <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-foreground mb-4">
                מי היא ד״ר אנה ברמלי
              </h2>
            </motion.div>

            <div className="grid lg:grid-cols-2 gap-12">
              {/* H3 - השכלה והכשרות */}
              <motion.div
                initial={{ opacity: 0, x: -20 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
              >
                <h3 className="text-xl md:text-2xl font-bold text-foreground mb-6 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-accent flex items-center justify-center">
                    <GraduationCap className="w-5 h-5 text-primary" />
                  </div>
                  השכלה והכשרות עיקריות
                </h3>
                <div className="space-y-4">
                  {education.map((item, index) => (
                    <div key={index} className="bg-background rounded-xl p-4 border border-border">
                      <span className="text-sm text-primary font-medium">{item.period}</span>
                      <h4 className="text-foreground font-semibold mt-1">{item.title}</h4>
                      <p className="text-sm text-muted-foreground">{item.institution}</p>
                    </div>
                  ))}
                </div>
              </motion.div>

              {/* H3 - ניסיון קליני */}
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
              >
                <h3 className="text-xl md:text-2xl font-bold text-foreground mb-6 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-accent flex items-center justify-center">
                    <Stethoscope className="w-5 h-5 text-primary" />
                  </div>
                  ניסיון קליני
                </h3>
                <div className="bg-background rounded-xl p-6 border border-border space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-2 h-2 rounded-full bg-primary mt-2" />
                    <p className="text-muted-foreground">שנים של עבודה במערכת הציבורית ובמרכזים רפואיים מובילים בישראל ובארה״ב</p>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="w-2 h-2 rounded-full bg-primary mt-2" />
                    <p className="text-muted-foreground">ניסיון בטיפול במבוגרים וילדים, כולל תינוקות</p>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="w-2 h-2 rounded-full bg-primary mt-2" />
                    <p className="text-muted-foreground">ניהול תסמינים כרוניים ומחלות אלרגיות מורכבות</p>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="w-2 h-2 rounded-full bg-primary mt-2" />
                    <p className="text-muted-foreground">ייעוץ לפני טיסות, חיסונים ותרופות</p>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="w-2 h-2 rounded-full bg-primary mt-2" />
                    <p className="text-muted-foreground">הכשרות ועדכוני השתלמויות מקצועיות בכנסים רפואיים מוכרים</p>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* H2 - תחומי התמחות ושירותים */}
        <section className="py-16 md:py-24">
          <div className="container-medical">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-center mb-12"
            >
              <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-foreground mb-4">
                תחומי התמחות ושירותים בקליניקה הפרטית
              </h2>
            </motion.div>

            {/* H3 - בדיקות ואבחון */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="mb-12"
            >
              <h3 className="text-xl md:text-2xl font-bold text-foreground mb-6 text-center">
                בדיקות ואבחון
              </h3>
              <div className="grid md:grid-cols-3 gap-6">
                {services.diagnosis.map((item, index) => (
                  <div key={index} className="bg-card rounded-xl p-6 border border-border text-center">
                    <div className="w-14 h-14 rounded-xl bg-accent flex items-center justify-center mx-auto mb-4">
                      <item.icon className="w-7 h-7 text-primary" />
                    </div>
                    <h4 className="text-lg font-semibold text-foreground mb-2">{item.title}</h4>
                    <p className="text-sm text-muted-foreground">{item.desc}</p>
                  </div>
                ))}
              </div>
            </motion.div>

            {/* H3 - טיפולים ושלבי טיפול */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="mb-12"
            >
              <h3 className="text-xl md:text-2xl font-bold text-foreground mb-6 text-center">
                טיפולים ושלבי טיפול
              </h3>
              <div className="grid md:grid-cols-3 gap-6">
                {services.treatments.map((item, index) => (
                  <div key={index} className="bg-card rounded-xl p-6 border border-border text-center">
                    <div className="w-14 h-14 rounded-xl bg-accent flex items-center justify-center mx-auto mb-4">
                      <item.icon className="w-7 h-7 text-primary" />
                    </div>
                    <h4 className="text-lg font-semibold text-foreground mb-2">{item.title}</h4>
                    <p className="text-sm text-muted-foreground">{item.desc}</p>
                  </div>
                ))}
              </div>
            </motion.div>

            {/* H3 - אוכלוסיות ומצבים מיוחדים */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
            >
              <h3 className="text-xl md:text-2xl font-bold text-foreground mb-6 text-center">
                אוכלוסיות ומצבים מיוחדים
              </h3>
              <div className="grid md:grid-cols-3 gap-6">
                {services.populations.map((item, index) => (
                  <div key={index} className="bg-card rounded-xl p-6 border border-border text-center">
                    <div className="w-14 h-14 rounded-xl bg-accent flex items-center justify-center mx-auto mb-4">
                      <item.icon className="w-7 h-7 text-primary" />
                    </div>
                    <h4 className="text-lg font-semibold text-foreground mb-2">{item.title}</h4>
                    <p className="text-sm text-muted-foreground">{item.desc}</p>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>
        </section>

        {/* H2 - גישת הטיפול */}
        <section className="py-16 md:py-24 bg-card">
          <div className="container-medical">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="max-w-3xl mx-auto text-center"
            >
              <div className="w-16 h-16 rounded-full bg-accent flex items-center justify-center mx-auto mb-8">
                <Heart className="w-8 h-8 text-primary" />
              </div>
              <h2 className="text-2xl md:text-3xl font-bold text-foreground mb-6">
                גישת הטיפול והאמנות הקלינית
              </h2>
              <p className="text-lg text-muted-foreground leading-relaxed">
                ד״ר ברמלי מקפידה על אבחון מדויק, הסבר ברור למטופל ולמשפחה, תכנון טיפולי מותאם אישית ומעקב שוטף. 
                הדגש הוא על טיפול פרטני, פרקטי וארוך-טווח אשר משלב ראיות עדכניות וניסיון קליני. 
                כל מטופל מקבל תשומת לב מלאה, זמן להסברים ותוכנית טיפול מותאמת לצרכיו הייחודיים.
              </p>
            </motion.div>
          </div>
        </section>

        {/* H2 - ניסיון, הישגים והמלצות (E-E-A-T) */}
        <section className="py-16 md:py-24">
          <div className="container-medical">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-center mb-12"
            >
              <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-foreground mb-4">
                ניסיון, הסמכות ואימות מקצועי
              </h2>
            </motion.div>

            <div className="grid md:grid-cols-3 gap-8">
              {/* H3 - ניסיון מקצועי */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                className="bg-card rounded-xl p-6 border border-border"
              >
                <div className="w-12 h-12 rounded-xl bg-accent flex items-center justify-center mb-4">
                  <Award className="w-6 h-6 text-primary" />
                </div>
                <h3 className="text-lg font-bold text-foreground mb-4">ניסיון מקצועי מרכזי</h3>
                <ul className="space-y-2 text-muted-foreground">
                  <li>• פרס המדריך המצטיין 2019-2020, אוניברסיטת תל אביב</li>
                  <li>• מרצה בקורסי הכנה לבחינות רישוי ברפואה</li>
                  <li>• רופאה מתנדבת במחנה כפר הירדן לילדים עם מחלות כרוניות</li>
                </ul>
              </motion.div>

              {/* H3 - אישורים ורישיונות */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.1 }}
                className="bg-card rounded-xl p-6 border border-border"
              >
                <div className="w-12 h-12 rounded-xl bg-accent flex items-center justify-center mb-4">
                  <Shield className="w-6 h-6 text-primary" />
                </div>
                <h3 className="text-lg font-bold text-foreground mb-4">אישורים ורישיונות</h3>
                <ul className="space-y-2 text-muted-foreground">
                  <li>• רישיון רפואה ישראלי מס׳ 132226</li>
                  <li>• ECFMG Certification מס׳ 0-829-897-8</li>
                  <li>• מומחית ברפואת ילדים - משרד הבריאות</li>
                  <li>• פרסומים רפואיים הניתנים לאימות ב-PubMed</li>
                </ul>
              </motion.div>

              {/* H3 - independent verification */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.2 }}
                className="bg-card rounded-xl p-6 border border-border"
              >
                <div className="w-12 h-12 rounded-xl bg-accent flex items-center justify-center mb-4">
                  <MessageCircle className="w-6 h-6 text-primary" />
                </div>
                <h3 className="text-lg font-bold text-foreground mb-4">אימות ממקורות חיצוניים</h3>
                <ul className="space-y-3 text-sm">
                  <li>
                    <a href="https://www.schneider.org.il/?ArticleID=2506&CategoryID=839" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline inline-flex items-center gap-1.5">
                      צוות מכון האלרגיה בשניידר <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </li>
                  <li>
                    <a href="https://pubmed.ncbi.nlm.nih.gov/?term=Brameli+A" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline inline-flex items-center gap-1.5">
                      פרסומים ב-PubMed <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </li>
                  <li>
                    <a href="https://orcid.org/0009-0005-6489-6525" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline inline-flex items-center gap-1.5">
                      מזהה ORCID <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </li>
                </ul>
              </motion.div>
            </div>
          </div>
        </section>

        <section className="py-8 md:py-12" aria-labelledby="schneider-articles-heading">
          <div className="container-medical max-w-3xl">
            <h2 id="schneider-articles-heading" className="text-2xl font-bold mb-4">מאמרים להורים מאת ד״ר אנה ברמלי באתר שניידר</h2>
            <p className="text-muted-foreground mb-4">מאמרים שפורסמו באתר מרכז שניידר לרפואת ילדים, עם שם המחברת ותאריך הפרסום במקור.</p>
            <ul className="space-y-4">
              <li>
                <a href="https://www.schneider.org.il/?ArticleID=6211&CategoryID=1003" target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4">פריחה בזמן מוקסיפן? לא בטוח שזו אלרגיה</a>
                <p className="text-sm text-muted-foreground">פורסם באתר שניידר ב-6 באוגוסט 2026.</p>
              </li>
              <li>
                <a href="https://pedendo.schneider.org.il/?ArticleID=6164&CategoryID=857" target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4">כשהעקיצה נראית מפחידה: מה באמת קורה לילדים אחרי עקיצת יתוש?</a>
                <p className="text-sm text-muted-foreground">פורסם באתר שניידר ב-16 ביוני 2026.</p>
              </li>
            </ul>
          </div>
        </section>

        {/* H2 - מחקר ופרסומים */}
        <ResearchPublicationsSection />

        {/* Expert Authority Card - sidebar-style on desktop */}
        <section className="py-8 md:py-12">
          <div className="container-medical">
            <div className="max-w-md mx-auto">
              <ExpertAuthorityCard />
            </div>
          </div>
        </section>

        {/* H2 - שאלות נפוצות (FAQ) */}
        <section className="py-16 md:py-24 bg-muted/50">
          <div className="container-medical">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-center mb-12"
            >
              <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-foreground mb-4">
                שאלות נפוצות
              </h2>
              <p className="text-muted-foreground">תשובות לשאלות הנפוצות ביותר</p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="max-w-3xl mx-auto"
            >
              <Accordion type="single" collapsible className="space-y-4">
                {faqs.map((faq, index) => (
                  <AccordionItem 
                    key={index} 
                    value={`item-${index}`}
                    className="bg-card rounded-xl border border-border px-6"
                  >
                    <AccordionTrigger className="text-right hover:no-underline">
                      <h3 className="text-foreground font-medium text-right">{faq.question}</h3>
                    </AccordionTrigger>
                    <AccordionContent className="text-muted-foreground">
                      {faq.answer}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </motion.div>
          </div>
        </section>

        {/* Internal SEO Link */}
        <section className="py-8 md:py-12">
          <div className="container-medical">
            <div className="max-w-3xl mx-auto text-center">
              <p className="text-muted-foreground">
                למידע נוסף על הרקע המקצועי, ההשכלה וההתמחויות של ד״ר אנה ברמלי - בקרו בעמוד{" "}
                <Link to="/whois" className="text-primary hover:underline font-medium">
                  מי היא ד״ר אנה ברמלי
                </Link>.
              </p>
            </div>
          </div>
        </section>

        {/* H2 - CTA Section */}
        <section className="py-16 md:py-24 bg-primary/5">
          <div className="container-medical">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="max-w-3xl mx-auto"
            >
              <div className="text-center mb-8">
                <h2 className="text-2xl md:text-3xl font-bold text-foreground mb-4">
                  חיבור ברור לטיפול פרטי
                </h2>
                <p className="text-lg text-muted-foreground">
                  בקליניקה הפרטית של ד״ר אנה ברמלי ניתן לפנות לצורך בירור אלרגולוגי, התאמת בדיקות ובניית תוכנית טיפול אישית.
                  זמינות התורים והבדיקות המתאימות נקבעות לפי הפנייה וההערכה הרפואית.
                </p>
              </div>

              <div className="grid md:grid-cols-2 gap-8">
                {/* H3 - כיצד לקבוע תור */}
                <div className="bg-card rounded-xl p-6 border border-border">
                  <h3 className="text-lg font-bold text-foreground mb-4">כיצד לקבוע תור פרטי</h3>
                  <div className="space-y-3 text-muted-foreground mb-6">
                    <div className="flex items-center gap-3">
                      <ExternalLink className="w-5 h-5 text-primary" />
                      <span>טופס אונליין באתר</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <MessageCircle className="w-5 h-5 text-primary" />
                      <span>הודעת וואטסאפ</span>
                    </div>
                  </div>
                  <Button variant="default" className="w-full shadow-teal" asChild>
                    <Link to="/book">
                      <Phone className="w-5 h-5 ml-2" />
                      קביעת תור עכשיו
                    </Link>
                  </Button>
                </div>

                {/* H3 - מה להביא לפגישה */}
                <div className="bg-card rounded-xl p-6 border border-border">
                  <h3 className="text-lg font-bold text-foreground mb-4">מה להביא לפגישה הראשונה</h3>
                  <ul className="space-y-3 text-muted-foreground">
                    <li className="flex items-start gap-3">
                      <FileText className="w-5 h-5 text-primary mt-0.5" />
                      <span>הפניות רלוונטיות (אם יש)</span>
                    </li>
                    <li className="flex items-start gap-3">
                      <FileText className="w-5 h-5 text-primary mt-0.5" />
                      <span>תוצאות בדיקות קודמות</span>
                    </li>
                    <li className="flex items-start gap-3">
                      <Pill className="w-5 h-5 text-primary mt-0.5" />
                      <span>רשימת תרופות נוכחיות</span>
                    </li>
                    <li className="flex items-start gap-3">
                      <FileText className="w-5 h-5 text-primary mt-0.5" />
                      <span>תיעוד תגובות אלרגיות קודמות</span>
                    </li>
                  </ul>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* H2 - פרטי קשר ומיקום */}
        <section className="py-16 md:py-24">
          <div className="container-medical">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-center mb-12"
            >
              <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-foreground mb-4">
                פרטי קשר ומיקום
              </h2>
            </motion.div>

            <div className="grid md:grid-cols-2 gap-8 max-w-4xl mx-auto">
              <motion.div
                initial={{ opacity: 0, x: -20 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                className="bg-card rounded-xl p-6 border border-border"
              >
                <div className="space-y-4">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-accent flex items-center justify-center">
                      <MapPin className="w-6 h-6 text-primary" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-foreground">כתובת הקליניקה</h3>
                      <p className="text-muted-foreground">{CLINIC.address}</p>
                      <p className="text-muted-foreground text-sm">{CLINIC.hoursLabel}, בתיאום מראש.</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-accent flex items-center justify-center">
                      <Navigation className="w-6 h-6 text-primary" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-foreground">נגישות וחניה</h3>
                      <p className="text-muted-foreground">{CLINIC.accessLabel}</p>
                    </div>
                  </div>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, x: 20 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                className="bg-card rounded-xl border border-border overflow-hidden"
              >
                <iframe
                  src={CLINIC.mapsEmbedUrl}
                  width="100%"
                  height="300"
                  style={{ border: 0 }}
                  allowFullScreen
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  title="מיקום קליניקת ד״ר אנה ברמלי"
                  className="grayscale hover:grayscale-0 transition-all duration-300"
                />
              </motion.div>
            </div>
          </div>
        </section>

        {/* H2 - משאבים וקישורים פנימיים */}
        <section className="py-16 md:py-24 bg-card">
          <div className="container-medical">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-center mb-12"
            >
              <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-foreground mb-4">
                משאבים וקישורים שימושיים
              </h2>
              <p className="text-muted-foreground">מאמרי עומק חתומים על ידי ד״ר ברמלי</p>
            </motion.div>

            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4 max-w-5xl mx-auto">
              {internalResources.map((resource, index) => (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: index * 0.1 }}
                >
                  <Link 
                    to={resource.href}
                    className="block bg-background rounded-xl p-4 border border-border hover:border-primary/50 hover:shadow-md transition-all group"
                  >
                    <div className="flex items-center gap-3">
                      <BookOpen className="w-5 h-5 text-primary" />
                      <span className="text-foreground group-hover:text-primary transition-colors">{resource.title}</span>
                    </div>
                  </Link>
                </motion.div>
              ))}
            </div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-center mt-8"
            >
              <Button variant="outline" asChild>
                <Link to="/faq">
                  לכל השאלות הנפוצות
                </Link>
              </Button>
            </motion.div>
          </div>
        </section>

        {/* H2 - שאלות נפוצות על בדיקות אלרגיה */}
        <section className="py-16 md:py-24">
          <div className="container-medical">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-center mb-12"
            >
              <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-foreground mb-4">
                שאלות נפוצות על בדיקות אלרגיה
              </h2>
            </motion.div>

            <div className="max-w-4xl mx-auto space-y-8">
              {allergyTestFaqs.map((faq, index) => (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: index * 0.05 }}
                  className="bg-card rounded-xl p-6 border border-border"
                >
                  <h3 className="text-lg md:text-xl font-bold text-foreground mb-3">
                    {faq.question}
                  </h3>
                  <p className="text-muted-foreground leading-relaxed">
                    {faq.answer}
                  </p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>
    </>
  );
};


export default DrAnnaBrameli;
