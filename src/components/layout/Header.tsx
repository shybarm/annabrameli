import { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu, X, Phone, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { trackBookAppointmentClick } from "@/lib/analytics";

// Link to existing homepage content; do not expose pages awaiting review.
const navLinks: { href: string; label: string; matchPrefix?: string }[] = [
  { href: "/#about-clinic", label: "הכירו את הרופאה" },
  { href: "/#clinic-services", label: "תחומי טיפול" },
  { href: "/#patient-guides", label: "מידע למטופלים" },
  { href: "/contact", label: "יצירת קשר" },
];

export const Header = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const location = useLocation();
  const { user, isStaff } = useAuth();

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    setIsOpen(false);
    if (location.hash) {
      const frame = requestAnimationFrame(() => {
        document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [location]);

  return (
    <header
      className={`clinic-header sticky top-0 z-50 transition-all duration-300 ${
        isScrolled
          ? "bg-background border-b border-border"
          : "bg-background border-b border-border/50"
      }`}
    >
      <a href="#main-content" className="clinic-skip-link">דילוג לתוכן</a>
      <nav className="container-medical" aria-label="ניווט ראשי">
        <div className="flex items-center justify-between h-[72px]">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-3 group">
            <img
              src="/images/optimized/avatar-80.webp"
              srcSet="/images/optimized/avatar-80.webp 2x, /images/optimized/avatar-120.webp 3x"
              width={40}
              height={40}
              alt="ד״ר אנה ברמלי - אלרגיה ואימונולוגיה"
              className="w-10 h-10 rounded-xl object-cover object-top shadow-teal transition-transform duration-200 group-hover:scale-105"
            />
            <div>
              <span className="block text-base font-bold text-foreground leading-tight">ד״ר אנה ברמלי</span>
              <p className="text-[11px] text-muted-foreground leading-tight">אלרגיה ואימונולוגיה</p>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden lg:flex items-center gap-0.5">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                to={link.href}
                onClick={() => setIsOpen(false)}
                className={`relative px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 ${
                  location.pathname === link.href || (link.matchPrefix && location.pathname.startsWith(link.matchPrefix))
                    ? "text-primary bg-accent"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                }`}
              >
                {link.label}
              </Link>
            ))}
          </div>

          {/* CTA Buttons */}
          <div className="hidden lg:flex items-center gap-3">
            {user && isStaff ? (
              <Button variant="ghost" size="sm" asChild>
                <Link to="/admin">
                  <Settings className="w-4 h-4 ml-1.5" />
                  ניהול
                </Link>
              </Button>
            ) : (
              <Button variant="ghost" size="sm" asChild>
                <Link to="/auth">
                  <Settings className="w-4 h-4 ml-1.5" />
                  כניסת צוות
                </Link>
              </Button>
            )}
            <Button size="sm" asChild>
              <Link to="/book" onClick={() => trackBookAppointmentClick("header_desktop")}>
                <Phone className="w-4 h-4 ml-1.5" />
                קביעת תור
              </Link>
            </Button>
          </div>

          {/* Mobile Menu Button */}
          <button
            onClick={() => setIsOpen(!isOpen)}
            onKeyDown={(event) => { if (event.key === "Escape") setIsOpen(false); }}
            className="lg:hidden p-2.5 rounded-xl hover:bg-muted transition-colors"
            aria-label={isOpen ? "סגירת תפריט" : "פתיחת תפריט"}
            aria-expanded={isOpen}
            aria-controls="clinic-mobile-nav"
          >
            {isOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Navigation */}

          {isOpen && (
            <div
              id="clinic-mobile-nav"
              className="lg:hidden overflow-hidden"
            >
              <div className="py-4 border-t border-border/50 space-y-1">
                {navLinks.map((link) => (
                  <Link
                    key={link.href}
                    to={link.href}
                onClick={() => setIsOpen(false)}
                    className={`block px-4 py-3 rounded-xl text-base font-medium transition-colors ${
                      location.pathname === link.href || (link.matchPrefix && location.pathname.startsWith(link.matchPrefix))
                        ? "bg-accent text-accent-foreground"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted"
                    }`}
                  >
                    {link.label}
                  </Link>
                ))}
                <div className="pt-4 px-4 space-y-3">
                  {user && isStaff ? (
                    <Button variant="outline" className="w-full" asChild>
                      <Link to="/admin">
                        <Settings className="w-4 h-4 ml-1.5" />
                        ניהול
                      </Link>
                    </Button>
                  ) : (
                    <Button variant="ghost" className="w-full" asChild>
                      <Link to="/auth">
                        <Settings className="w-4 h-4 ml-1.5" />
                        כניסת צוות
                      </Link>
                    </Button>
                  )}
                  <Button className="w-full" asChild>
                    <Link to="/book" onClick={() => trackBookAppointmentClick("header_mobile")}>
                      <Phone className="w-4 h-4 ml-1.5" />
                      קביעת תור
                    </Link>
                  </Button>
                </div>
              </div>
            </div>
          )}

      </nav>
    </header>
  );
};
