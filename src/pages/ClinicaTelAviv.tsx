import { Helmet } from "react-helmet-async";
import { MapPin, Phone } from "lucide-react";
import { trackPhoneClick } from "@/lib/analytics";

// A dedicated incoming number distinguishes these calls at the switchboard.
const number = import.meta.env.VITE_CLINICA_CALLBACK_DID || "";
const ready = /^972[2-9]\d{7,8}$/.test(number) && number !== "972555070399";

export default function ClinicaTelAviv() {
  return (
    <main dir="rtl" id="main-content" className="min-h-screen bg-stone-50 text-slate-900">
      <Helmet>
        <title>ד״ר אנה ברמלי | ייעוץ אלרגיה בקליניקה תל אביב</title>
        <meta name="robots" content="noindex,follow" />
        <meta name="description" content="ייעוץ אלרגיה פרטי לילדים ולמבוגרים אצל ד״ר אנה ברמלי בקליניקה תל אביב, יגאל אלון 82. פרטי הגעה ובקשת שיחה חוזרת משרון." />
      </Helmet>
      <div className="mx-auto max-w-5xl px-6 py-8 sm:px-10 sm:py-12">
        <img src="/images/clinica-tel-aviv.png" alt="קליניקה" width="1024" height="309" className="mb-8 w-32 sm:mb-14 sm:w-44" />
        <section className="grid items-center gap-6 sm:grid-cols-[3fr_2fr] sm:gap-12">
          <div>
            <p className="mb-3 text-lg text-teal-800">קליניקה תל אביב</p>
            <h1 className="text-4xl font-bold leading-tight sm:text-6xl">ד״ר אנה ברמלי</h1>
            <p className="mt-4 text-xl">ייעוץ אלרגיה פרטי לילדים ולמבוגרים</p>
            <p className="mt-2 text-slate-600">מומחית ברפואת ילדים, אלרגיה ואימונולוגיה קלינית</p>
            <p className="mt-6 flex items-center gap-2"><MapPin size={19} aria-hidden="true" /> יגאל אלון 82, תל אביב, בניין סוזוקי, קומה 4</p>
          </div>
          <img src="/images/optimized/portrait-768.webp" alt="ד״ר אנה ברמלי" className="w-36 rounded-2xl sm:w-full" />
        </section>
        <section className="mt-8 rounded-2xl border border-teal-900/15 bg-white p-6 sm:p-9">
          <h2 className="text-2xl font-semibold">שיחה חוזרת משרון, מזכירת המרפאה</h2>
          {ready ? <>
            <p className="my-4 max-w-xl leading-7">התקשרו והקישו 1 בתפריט הקולי. תקבלו הודעת וואטסאפ שבה תוכלו לציין את שמכם ומתי נוח לדבר. שרון תחזור אליכם בטלפון לתיאום.</p>
            <a className="inline-flex items-center gap-3 rounded-lg bg-teal-800 px-6 py-3 font-semibold text-white" href={`tel:+${number}`} onClick={() => trackPhoneClick("clinica_tel_aviv", "+" + number)}>
              <Phone size={18} aria-hidden="true" />חיוג לבקשת שיחה חוזרת
            </a>
          </> : <p className="mt-3">האפשרות לבקש שיחה חוזרת תיפתח עם תחילת הקבלה בתל אביב.</p>}
        </section>
        <footer className="mt-6 flex gap-6 text-sm underline">
          <a href="/privacy">פרטיות</a><a href="/accessibility">נגישות</a>
        </footer>
      </div>
    </main>
  );
}
