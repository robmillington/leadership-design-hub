import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import { AnimatedBackground } from "./components/AnimatedBackground";
import { PageTransition } from "./components/PageTransition";
import { Header } from "./components/Header";
import { ErrorBoundary } from "./components/ErrorBoundary";
import Index from "./pages/Index";
import CaseStudies from "./pages/CaseStudies";
import CaseStudyDetail from "./pages/CaseStudyDetail";
import Writing from "./pages/Writing";
import WritingDetail from "./pages/WritingDetail";
import Leadership from "./pages/Leadership";
import About from "./pages/About";
import NotFound from "./pages/NotFound";

function AnimatedRoutes() {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait" initial={false}>
      <PageTransition key={location.pathname}>
        <Routes location={location}>
          <Route path="/" element={<Index />} />
          <Route path="/case-studies" element={<CaseStudies />} />
          <Route path="/case-studies/:slug" element={<CaseStudyDetail />} />
          <Route path="/writing" element={<Writing />} />
          <Route path="/writing/:slug" element={<WritingDetail />} />
          <Route path="/leadership" element={<Leadership />} />
          <Route path="/about" element={<About />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </PageTransition>
    </AnimatePresence>
  );
}

const App = () => (
  <ErrorBoundary>
    <AnimatedBackground />
    <BrowserRouter>
      <Header />
      <AnimatedRoutes />
    </BrowserRouter>
  </ErrorBoundary>
);

export default App;
