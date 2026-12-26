import { useCallback, useEffect, useRef } from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, useSearchParams, useNavigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { SeoManager } from "@/components/SeoManager";
import { Navbar } from "@/components/landing/Navbar";
import { Hero } from "@/components/landing/Hero";
import { Committees } from "@/components/landing/Committees";
import { WhyAttend } from "@/components/landing/WhyAttend";
import { Fees } from "@/components/landing/Fees";
import { RegisterForm } from "@/components/landing/RegisterForm";
import { CampusAmbassador } from "@/components/landing/CampusAmbassador";
import { FAQ } from "@/components/landing/FAQ";
import { Footer } from "@/components/landing/Footer";
import { WhatsAppFloat } from "@/components/landing/WhatsAppFloat";
import Admin from "@/pages/Admin";
import KvaRegister from "@/pages/KvaRegister";
import Matrix from "@/pages/Matrix";
import Status from "@/pages/Status";
import Terms from "@/pages/Terms";

function Landing() {
  const navigate = useNavigate();
  const scrollToRegister = useCallback(() => {
    document.getElementById("register")?.scrollIntoView({ behavior: "smooth" });
  }, []);

  const goToKvaRegister = useCallback(() => {
    navigate("/kva");
  }, [navigate]);

  return (
    <div className="App font-body">
      <Hero onRegister={scrollToRegister} onKvaRegister={goToKvaRegister} />
      <Committees />
      <WhyAttend />
      <Fees onRegister={scrollToRegister} />
      <RegisterForm />
      <CampusAmbassador />
      <FAQ />
      <Footer />
      <WhatsAppFloat />
    </div>
  );
}

// Keeps the same header mounted across every public page and handles in-page anchors.
function PublicLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const previousPath = useRef(location.pathname);

  const scrollToRegister = useCallback(() => {
    if (location.pathname === "/") {
      document.getElementById("register")?.scrollIntoView({ behavior: "smooth" });
    } else {
      navigate("/#register");
    }
  }, [location.pathname, navigate]);

  useEffect(() => {
    const pathChanged = previousPath.current !== location.pathname;
    previousPath.current = location.pathname;
    if (location.hash) {
      const id = decodeURIComponent(location.hash.slice(1));
      const timer = setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({
          behavior: pathChanged ? "instant" : "smooth",
          block: "start",
        });
      }, pathChanged ? 100 : 0);
      return () => clearTimeout(timer);
    }
    window.scrollTo(0, 0);
    return undefined;
  }, [location.pathname, location.hash]);

  return (
    <>
      <Navbar onRegister={scrollToRegister} />
      <Outlet />
    </>
  );
}

function AdminShortLink() {
  const [params] = useSearchParams();
  const k = params.get("k");
  return <Navigate to={k ? `/admin?key=${encodeURIComponent(k)}` : "/admin"} replace />;
}

function App() {
  return (
    <BrowserRouter>
      <SeoManager />
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/" element={<Landing />} />
          <Route path="/kva" element={<KvaRegister />} />
          <Route path="/matrix" element={<Matrix />} />
          <Route path="/status" element={<Status />} />
          <Route path="/terms" element={<Terms />} />
        </Route>
        <Route path="/admin" element={<Admin />} />
        <Route path="/a" element={<AdminShortLink />} />
      </Routes>
      <Toaster position="top-center" richColors />
    </BrowserRouter>
  );
}

export default App;
