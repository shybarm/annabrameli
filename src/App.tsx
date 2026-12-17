import { DirectionProvider } from "@radix-ui/react-direction";
import { adminNavPages } from "@/lib/adminNavPages";
import { RouteScrollReset } from "@/components/RouteScrollReset";
import React from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Routes, Route, Navigate, useMatch } from "react-router-dom";
import { AuthProvider, setQueryClientRef } from "@/hooks/useAuth";
import { ClinicProvider } from "@/contexts/ClinicContext";
import { PageContentProvider } from "@/contexts/PageContentContext";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { MedicalDisclaimer } from "@/components/MedicalDisclaimer";
const ChatWidget = React.lazy(() => import("@/components/chat/ChatWidget").then((module) => ({ default: module.ChatWidget })));
const ChatAutoOpen = React.lazy(() => import("@/components/chat/ChatAutoOpen"));
import { AccessibilityMenu } from "@/components/AccessibilityMenu";
import { SiteWideSchema } from "@/components/seo/SiteWideSchema";
import { AnalyticsRouteTracker } from "@/components/analytics/AnalyticsRouteTracker";
import Index from "./pages/Index";
import About from "./pages/About";
import Services from "./pages/Services";
import Updates from "./pages/Updates";
import FAQ from "./pages/FAQ";
import Contact from "./pages/Contact";
const Auth = React.lazy(() => import("./pages/Auth"));
const OAuthConsent = React.lazy(() => import("./pages/OAuthConsent"));
const ResetPassword = React.lazy(() => import("./pages/ResetPassword"));
const PatientIntake = React.lazy(() => import("./pages/PatientIntake"));
const AdminDashboard = React.lazy(adminNavPages["/admin"]);
const WebsiteLeads = React.lazy(adminNavPages["/admin/leads"]);
const PatientsList = React.lazy(adminNavPages["/admin/patients"]);
const PatientDetail = React.lazy(() => import("./pages/admin/PatientDetail"));
const NewPatient = React.lazy(() => import("./pages/admin/NewPatient"));
const AppointmentsList = React.lazy(adminNavPages["/admin/appointments"]);
const AppointmentDetail = React.lazy(() => import("./pages/admin/AppointmentDetail"));
const NewAppointment = React.lazy(() => import("./pages/admin/NewAppointment"));
const BillingPage = React.lazy(adminNavPages["/admin/billing"]);
const NewInvoice = React.lazy(() => import("./pages/admin/NewInvoice"));
const InvoiceDetail = React.lazy(() => import("./pages/admin/InvoiceDetail"));
const ExpensesPage = React.lazy(adminNavPages["/admin/expenses"]);
const WhatsAppInbox = React.lazy(() => import("./pages/admin/WhatsAppInbox"));
const MessagesPage = React.lazy(() => import("./pages/admin/MessagesPage"));
const SettingsPage = React.lazy(adminNavPages["/admin/settings"]);
const TeamPage = React.lazy(adminNavPages["/admin/team"]);
const ReferralDashboard = React.lazy(() => import("./pages/admin/ReferralDashboard"));
const StaffIntake = React.lazy(() => import("./pages/admin/StaffIntake"));
const AuditLogPage = React.lazy(() => import("./pages/admin/AuditLogPage"));
const DoctorDiaryPage = React.lazy(adminNavPages["/admin/doctor-diary"]);
const WorkHoursPage = React.lazy(adminNavPages["/admin/work-hours"]);
const CancellationsReport = React.lazy(adminNavPages["/admin/cancellations"]);
import GuestBooking from "./pages/GuestBooking";
const BookingSuccess = React.lazy(() => import("./pages/BookingSuccess"));
const ContactSuccess = React.lazy(() => import("./pages/ContactSuccess"));
const JoinTeam = React.lazy(() => import("./pages/JoinTeam"));
const PatientInviteAccept = React.lazy(() => import("./pages/PatientInviteAccept"));
const VerifyBooking = React.lazy(() => import("./pages/VerifyBooking"));
const VerifyEmail = React.lazy(() => import("./pages/VerifyEmail"));
const MagicLink = React.lazy(() => import("./pages/MagicLink"));
const NotFound = React.lazy(() => import("./pages/NotFound"));
import PrivacyPolicy from "./pages/PrivacyPolicy";
import AccessibilityStatement from "./pages/AccessibilityStatement";
import SecurityPolicy from "./pages/SecurityPolicy";
import DrAnnaBrameli from "./pages/DrAnnaBrameli";
import WhoIs from "./pages/WhoIs";
import Blog from "./pages/Blog";
import BlogArticlePage from "./pages/BlogArticle";
import GoldenGuide from "./pages/GoldenGuide";
import GoldenGuideRights from "./pages/GoldenGuideRights";
import GoldenGuideTesting from "./pages/GoldenGuideTesting";
import RashAfterBamba from "./pages/knowledge/RashAfterBamba";
import RednessAroundMouth from "./pages/knowledge/RednessAroundMouth";
import BambaAt4Months from "./pages/knowledge/BambaAt4Months";
import VomitingAfterTahini from "./pages/knowledge/VomitingAfterTahini";
import DaysBetweenAllergens from "./pages/knowledge/DaysBetweenAllergens";
import GardenRefusal from "./pages/knowledge/GardenRefusal";
import EpiPenResponsibility from "./pages/knowledge/EpiPenResponsibility";
import MedicalAide from "./pages/knowledge/MedicalAide";
import SchoolTrip from "./pages/knowledge/SchoolTrip";
import AllergyCertificate from "./pages/knowledge/AllergyCertificate";
import SkinPrickPain from "./pages/knowledge/SkinPrickPain";
import BloodTestAllergy from "./pages/knowledge/BloodTestAllergy";
import OralFoodChallenge from "./pages/knowledge/OralFoodChallenge";
import PositiveWithoutSymptoms from "./pages/knowledge/PositiveWithoutSymptoms";
import PrivateVsPublic from "./pages/knowledge/PrivateVsPublic";
import AllergyPillar from "./pages/AllergyPillar";
import AllergyChildrenGuide from "./pages/AllergyChildrenGuide";
import FoodDesensitization from "./pages/FoodDesensitization";
const GeoOptimizationPage = React.lazy(adminNavPages["/admin/geo"]);
import PrivateAllergistLanding from "./pages/PrivateAllergistLanding";
import RegionalAllergist from "./pages/RegionalAllergist";

const AdminLayout = React.lazy(() => import("./components/admin/AdminLayout"));

// Load the interactive widget after the public HTML has hydrated. A suspended
// chat chunk can otherwise be interrupted by the initial session update.
function PublicChat() {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => { setMounted(true); }, []);
  return mounted ? (
    <React.Suspense fallback={null}>
      <ChatWidget />
      <ChatAutoOpen />
    </React.Suspense>
  ) : null;
}

// Layout for public pages
const PublicLayout = ({ children }: { children: React.ReactNode }) => (
  <div className="clinic-public min-h-screen flex flex-col">
    <Header />
    <main id="main-content" className="flex-1" tabIndex={-1}>{children}</main>
    <Footer />
    <PublicChat />
  </div>
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      retry: 1,
    },
  },
});

// Set the query client reference for auth signOut to clear cache
setQueryClientRef(queryClient);

/**
 * Removes duplicate head tags after Helmet hydrates.
 * Keeps Bing from counting static fallbacks together with route-specific Helmet tags.
 */
function useCleanPlatformMeta() {
  React.useEffect(() => {
    const cleanDuplicateMetaByName = (name: string) => {
      const metas = Array.from(document.head.querySelectorAll(`meta[name="${name}"]`));
      if (metas.length <= 1) return;

      const preferred = metas.find((el) => el.getAttribute("data-rh") === "true") || metas[metas.length - 1];
      metas.forEach((el) => {
        if (el !== preferred) el.remove();
      });
    };

    const cleanup = () => {
      document.head
        .querySelectorAll('meta[name="twitter:image"]:not([data-rh="true"])')
        .forEach((el) => el.remove());
      cleanDuplicateMetaByName("description");
    };
    cleanup();
    const timer = setTimeout(cleanup, 150);
    return () => clearTimeout(timer);
  }, []);
}

const App = () => {
  const adminRoute = useMatch("/admin/*");
  useCleanPlatformMeta();
  return (
  <DirectionProvider dir="rtl">
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <ClinicProvider>
        <PageContentProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <AccessibilityMenu />
          <>

            <SiteWideSchema />
            <AnalyticsRouteTracker />
            <RouteScrollReset />
            <React.Suspense fallback={<div className="min-h-[40vh]" aria-busy="true" />}>
            <Routes>
              {/* Public routes */}
              <Route path="/" element={<PublicLayout><Index /></PublicLayout>} />
              <Route path="/about" element={<PublicLayout><About /></PublicLayout>} />
              <Route path="/services" element={<PublicLayout><Services /></PublicLayout>} />
              <Route path="/allergist-private" element={<PublicLayout><PrivateAllergistLanding /></PublicLayout>} />
              <Route path="/allergist-central-sharon" element={<PublicLayout><RegionalAllergist /></PublicLayout>} />
              <Route path="/updates" element={<PublicLayout><Updates /></PublicLayout>} />
              <Route path="/faq" element={<PublicLayout><FAQ /></PublicLayout>} />
              <Route path="/contact" element={<PublicLayout><Contact /></PublicLayout>} />
              <Route path="/privacy" element={<PublicLayout><PrivacyPolicy /></PublicLayout>} />
              <Route path="/accessibility" element={<PublicLayout><AccessibilityStatement /></PublicLayout>} />
              <Route path="/security" element={<PublicLayout><SecurityPolicy /></PublicLayout>} />
              <Route path="/dr-anna-brameli" element={<PublicLayout><DrAnnaBrameli /></PublicLayout>} />
              <Route path="/whois" element={<PublicLayout><WhoIs /></PublicLayout>} />

              <Route path="/blog" element={<PublicLayout><Blog /></PublicLayout>} />
              <Route path="/blog/:slug" element={<PublicLayout><BlogArticlePage /></PublicLayout>} />
              <Route path="/guides" element={<Navigate to="/guides/אלרגיה-מדריך-מקיף" replace />} />
              <Route path="/guides/טעימות-ראשונות-אלרגנים" element={<PublicLayout><GoldenGuide /></PublicLayout>} />
              <Route path="/guides/זכויות-ילד-אלרגי-ישראל" element={<PublicLayout><GoldenGuideRights /></PublicLayout>} />
              <Route path="/guides/בדיקות-אלרגיה-ילדים-ישראל" element={<PublicLayout><GoldenGuideTesting /></PublicLayout>} />
              <Route path="/guides/אלרגיה-מדריך-מקיף" element={<PublicLayout><AllergyPillar /></PublicLayout>} />
              <Route path="/אלרגיה-בילדים-מדריך-מלא" element={<PublicLayout><AllergyChildrenGuide /></PublicLayout>} />
              <Route path="/desensitization" element={<Navigate to="/food-desensitization" replace />} />
              <Route path="/food-desensitization" element={<PublicLayout><FoodDesensitization /></PublicLayout>} />

              {/* Knowledge satellite articles */}
              <Route path="/knowledge/פריחה-אחרי-במבה" element={<PublicLayout><RashAfterBamba /></PublicLayout>} />
              <Route path="/knowledge/אודם-סביב-הפה-אחרי-אלרגן" element={<PublicLayout><RednessAroundMouth /></PublicLayout>} />
              <Route path="/knowledge/במבה-גיל-4-חודשים" element={<PublicLayout><BambaAt4Months /></PublicLayout>} />
              <Route path="/knowledge/הקאה-אחרי-טחינה" element={<PublicLayout><VomitingAfterTahini /></PublicLayout>} />
              <Route path="/knowledge/כמה-ימים-בין-אלרגנים" element={<PublicLayout><DaysBetweenAllergens /></PublicLayout>} />
              {/* Rights cluster satellites */}
              <Route path="/knowledge/גן-יכול-לסרב-לילד-אלרגי" element={<PublicLayout><GardenRefusal /></PublicLayout>} />
              <Route path="/knowledge/אפיפן-בגן-מי-אחראי" element={<PublicLayout><EpiPenResponsibility /></PublicLayout>} />
              <Route path="/knowledge/סייעת-רפואית-לילד-אלרגי" element={<PublicLayout><MedicalAide /></PublicLayout>} />
              <Route path="/knowledge/טיול-שנתי-ילד-אלרגי" element={<PublicLayout><SchoolTrip /></PublicLayout>} />
              <Route path="/knowledge/אישור-אלרגיה-למשרד-החינוך" element={<PublicLayout><AllergyCertificate /></PublicLayout>} />
              {/* Testing cluster satellites */}
              <Route path="/knowledge/תבחיני-עור-כואב-לילדים" element={<PublicLayout><SkinPrickPain /></PublicLayout>} />
              <Route path="/knowledge/בדיקת-דם-לאלרגיה-ילדים" element={<PublicLayout><BloodTestAllergy /></PublicLayout>} />
              <Route path="/knowledge/תגר-מזון-איך-זה-נראה" element={<PublicLayout><OralFoodChallenge /></PublicLayout>} />
              <Route path="/knowledge/בדיקה-חיובית-בלי-תסמינים" element={<PublicLayout><PositiveWithoutSymptoms /></PublicLayout>} />
              <Route path="/knowledge/בדיקות-אלרגיה-פרטי-או-קופה" element={<PublicLayout><PrivateVsPublic /></PublicLayout>} />
              {/* Auth */}
              <Route path="/auth" element={<Auth />} />
              <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />

              <Route path="/reset-password" element={<ResetPassword />} />
              
              {/* Patient Intake (public) */}
              <Route path="/intake/:token" element={<PatientIntake />} />
              
              {/* Guest Booking (public) */}
              <Route path="/book" element={<GuestBooking />} />
              <Route path="/book/success" element={<BookingSuccess />} />
              <Route path="/contact/success" element={<PublicLayout><ContactSuccess /></PublicLayout>} />
              
              {/* Booking Verification (public) */}
              <Route path="/verify-booking" element={<VerifyBooking />} />
              
              {/* Email Verification (public) */}
              <Route path="/verify-email" element={<VerifyEmail />} />
              <Route path="/magic" element={<MagicLink />} />
              
              {/* Team Join (public) */}
              <Route path="/join/:code" element={<JoinTeam />} />
              
              {/* Patient Invite (public) */}
              <Route path="/patient-invite/:code" element={<PatientInviteAccept />} />
              
              {/* Patient Portal - DISABLED per ISO 27799 */}
              {/* <Route path="/portal" element={<PatientPortal />} /> */}
              
              {/* Admin routes */}
              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<AdminDashboard />} />
                <Route path="leads" element={<WebsiteLeads />} />
                <Route path="patients" element={<PatientsList />} />
                <Route path="patients/new" element={<NewPatient />} />
                <Route path="patients/:id" element={<PatientDetail />} />
                <Route path="appointments" element={<AppointmentsList />} />
                <Route path="appointments/new" element={<NewAppointment />} />
                <Route path="appointments/:id" element={<AppointmentDetail />} />
                <Route path="billing" element={<BillingPage />} />
                <Route path="billing/new" element={<NewInvoice />} />
                <Route path="billing/:id" element={<InvoiceDetail />} />
                <Route path="expenses" element={<ExpensesPage />} />
                <Route path="whatsapp" element={<WhatsAppInbox />} />
                <Route path="messages" element={<MessagesPage />} />
                <Route path="team" element={<TeamPage />} />
                <Route path="referrals" element={<ReferralDashboard />} />
                <Route path="intake" element={<StaffIntake />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="audit-log" element={<AuditLogPage />} />
                <Route path="doctor-diary" element={<DoctorDiaryPage />} />
                <Route path="work-hours" element={<WorkHoursPage />} />
                <Route path="cancellations" element={<CancellationsReport />} />
                <Route path="geo" element={<GeoOptimizationPage />} />
              </Route>
              
              <Route path="*" element={<NotFound />} />
            </Routes>
            </React.Suspense>
            {!adminRoute && <MedicalDisclaimer />}
          </>
        </TooltipProvider>
        </PageContentProvider>
      </ClinicProvider>
    </AuthProvider>
  </QueryClientProvider>
  </DirectionProvider>
  );
};

export default App;
