import { useEffect } from 'react';
import Lenis from 'lenis';
import { AppProvider, useApp } from './context/AppContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { HomePage } from './pages/HomePage';
import { ExplorePage } from './pages/ExplorePage';
import { HotelDetailPage } from './pages/HotelDetailPage';
import { ComparePage } from './pages/ComparePage';
import { DestinationsPage } from './pages/DestinationsPage';
import { AboutContactPage } from './pages/AboutContactPage';
import { CustomerPortalPage } from './pages/CustomerPortalPage';
import { OwnerPortalPage } from './pages/OwnerPortalPage';
import { AdminPortalPage } from './pages/AdminPortalPage';
import { PaymentResultPage } from './pages/PaymentResultPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';

function SerenaireShell() {
  const { path } = useApp();

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const lenis = new Lenis({
      duration: 1.0,
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });
    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);
    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, []);

  let pageView = <HomePage />;
  if (path === '/explore') {
    pageView = <ExplorePage />;
  } else if (path.startsWith('/hotels/')) {
    const slug = path.replace('/hotels/', '').split('/')[0];
    pageView = <HotelDetailPage slug={slug} />;
  } else if (path === '/compare') {
    pageView = <ComparePage />;
  } else if (path === '/destinations') {
    pageView = <DestinationsPage />;
  } else if (path.startsWith('/destinations/')) {
    const slug = path.replace('/destinations/', '').split('/')[0];
    pageView = <DestinationsPage slug={slug} />;
  } else if (path === '/about') {
    pageView = <AboutContactPage />;
  } else if (path === '/signin' || path === '/login') {
    pageView = <CustomerPortalPage initialAuthMode="login" />;
  } else if (path === '/signup' || path === '/register') {
    pageView = <CustomerPortalPage initialAuthMode="register" />;
  } else if (path === '/account') {
    pageView = <CustomerPortalPage />;
  } else if (path === '/owner') {
    pageView = <OwnerPortalPage />;
  } else if (path === '/admin') {
    pageView = <AdminPortalPage />;
  } else if (path === '/reset-password') {
    pageView = <ResetPasswordPage />;
  } else if (path === '/payments/success') {
    pageView = <PaymentResultPage mode="success" />;
  } else if (path === '/payments/cancel') {
    pageView = <PaymentResultPage mode="cancel" />;
  }

  return (
    <div className="min-h-screen flex flex-col">
      <div className="grain-overlay" aria-hidden="true" />
      <Navbar />
      <main className="flex-1">{pageView}</main>
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <SerenaireShell />
    </AppProvider>
  );
}
