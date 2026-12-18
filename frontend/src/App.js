import { useCallback, useEffect } from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate, useSearchParams, useNavigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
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

  useEffect(() => {
    if (window.location.hash === "#register") {
      const t = setTimeout(scrollToRegister, 200);
      return () => clearTimeout(t);
    }
  }, [scrollToRegister]);

  return (
    <div className="App font-body">
      <Navbar onRegister={scrollToRegister} />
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

function AdminShortLink() {
  const [params] = useSearchParams();
  const k = params.get("k");
  return <Navigate to={k ? `/admin?key=${encodeURIComponent(k)}` : "/admin"} replace />;
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/a" element={<AdminShortLink />} />
        <Route path="/kva" element={<KvaRegister />} />
        <Route path="/matrix" element={<Matrix />} />
        <Route path="/status" element={<Status />} />
        <Route path="/terms" element={<Terms />} />
      </Routes>
      <Toaster position="top-center" richColors />
    </BrowserRouter>
  );
}

export default App;
