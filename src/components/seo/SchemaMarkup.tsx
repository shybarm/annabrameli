import { CLINIC, CLINIC_POSTAL_ADDRESS, CLINIC_OPENING_HOURS, CLINIC_SERVICES } from "@/data/clinic";
import { Helmet } from "react-helmet-async";

interface SchemaMarkupProps {
  type?: "physician" | "medicalWebPage" | "contactPage";
}

export const SchemaMarkup = ({ type = "physician" }: SchemaMarkupProps) => {
  const physicianSchema = {
    "@context": "https://schema.org",
    "@type": ["Physician", "Person"],
    "name": "ד״ר אנה ברמלי - מומחית לאלרגיה ואימונולוגיה",
    "image": "https://ihaveallergy.com/og-logo.png?v=6",
    "@id": "https://ihaveallergy.com/dr-anna-brameli#physician",
    "url": "https://ihaveallergy.com",
    "telephone": CLINIC.phoneE164,
    "address": CLINIC_POSTAL_ADDRESS,
    "openingHoursSpecification": CLINIC_OPENING_HOURS,
    "availableService": CLINIC_SERVICES.map(name => ({ "@type": "MedicalProcedure", name })),
    "medicalSpecialty": { "@type": "MedicalSpecialty", name: "Allergy and Immunology" },
    "knowsLanguage": ["he", "en"],
    "sameAs": [
      "https://medicine.vumc.org/department-directory/Anna-Brameli",
      "https://orcid.org/0009-0005-6489-6525",
    ],
    "worksFor": [
      {
        "@type": "MedicalOrganization",
        "name": "מרכז שניידר לרפואת ילדים בישראל",
        "url": "https://www.schneider.org.il/?ArticleID=2506&CategoryID=839",
      },
      {
        "@type": "MedicalOrganization",
        "name": "שירותי בריאות כללית",
        "url": "https://www.clalit.co.il/he/sefersherut/pages/doctordetails.aspx?edeptcode=45110&eservicecode=40&employeeid=F5893D4582BB72AB8A01880F37BD79D6",
      },
    ],
    "description": "מומחית לאלרגיה ואימונולוגיה לילדים ומבוגרים בהוד השרון. אבחון וטיפול באלרגיות למזון, אסתמה, ואלרגיה לתרופות.",
  };

  const medicalWebPageSchema = {
    "@context": "https://schema.org",
    "@type": "MedicalWebPage",
    name: "ד״ר אנה ברמלי | מומחית לאלרגיה ואימונולוגיה",
    description: "אתר רשמי של ד״ר אנה ברמלי, מומחית לאלרגיה ואימונולוגיה",
    mainEntity: {
      "@id": "https://ihaveallergy.com/dr-anna-brameli#physician",
    },
    specialty: "Allergy and Immunology",
    audience: {
      "@type": "MedicalAudience",
      audienceType: "Patient",
    },
  };

  const contactPageSchema = {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    name: "יצירת קשר וקביעת תור | ד״ר אנה ברמלי",
    description: "קביעת תור במרפאת אלרגיה של ד״ר אנה ברמלי בהוד השרון.",
    url: "https://ihaveallergy.com/contact",
    mainEntity: {
      "@type": ["Physician", "Person"],
      name: "ד״ר אנה ברמלי",
      address: CLINIC_POSTAL_ADDRESS,
      openingHoursSpecification: CLINIC_OPENING_HOURS,

    },
  };

  const schemas: Record<string, object> = {
    physician: physicianSchema,
    medicalWebPage: medicalWebPageSchema,
    contactPage: contactPageSchema,
  };

  const schema = schemas[type] || physicianSchema;

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>
    </Helmet>
  );
};
