import {Directory,Support} from "./pages/Market";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ReactNode, Suspense, lazy } from "react";
const AdminLoginPage = lazy(() => import("./admin/AdminLogin").then(module => ({default:module.AdminLoginPage})));
const AdminAuditPage = lazy(() => import("./admin/AdminPages").then(module => ({default:module.AdminAuditPage})));
const AdminBannersPage = lazy(() => import("./admin/AdminPages").then(module => ({default:module.AdminBannersPage})));
const AdminCategoriesPage = lazy(() => import("./admin/AdminPages").then(module => ({default:module.AdminCategoriesPage})));
const AdminCitiesPage = lazy(() => import("./admin/AdminPages").then(module => ({default:module.AdminCitiesPage})));
const AdminConversationsPage = lazy(() => import("./admin/AdminPages").then(module => ({default:module.AdminConversationsPage})));
const AdminDashboard = lazy(() => import("./admin/AdminPages").then(module => ({default:module.AdminDashboard})));
const AdminLayout = lazy(() => import("./admin/AdminPages").then(module => ({default:module.AdminLayout})));
const AdminListingsPage = lazy(() => import("./admin/AdminPages").then(module => ({default:module.AdminListingsPage})));
const AdminOffersPage = lazy(() => import("./admin/AdminPages").then(module => ({default:module.AdminOffersPage})));
const AdminReportsPage = lazy(() => import("./admin/AdminPages").then(module => ({default:module.AdminReportsPage})));
const AdminReviewsPage = lazy(() => import("./admin/AdminPages").then(module => ({default:module.AdminReviewsPage})));
const AdminSettingsPage = lazy(() => import("./admin/AdminPages").then(module => ({default:module.AdminSettingsPage})));
const AdminUserDetailPage = lazy(() => import("./admin/AdminPages").then(module => ({default:module.AdminUserDetailPage})));
const Finance = lazy(() => import("./pages/Market").then(m=>({default:m.Requests})));
const People = lazy(() => import("./admin/People").then(m=>({default:m.People})));
const Security = lazy(() => import("./admin/People").then(m=>({default:m.Security})));
import { Layout } from "./components/Layout";
import { Seo } from "./components/Seo";
import { FullSpinner } from "./components/ui";
import { useAuth } from "./context/AuthContext";
import { AccountPage, FavoritesPage, NotificationsPage } from "./pages/AccountPages";
import { ForgotPage, LoginPage, RegisterPage, ResetPage, VerifyEmailPage } from "./pages/AuthPages";
const CreateListingPage = lazy(() => import("./pages/CreateListingPage").then(module => ({default:module.CreateListingPage})));
import { HomePage } from "./pages/HomePage";
import { ListingPage, SellerPage } from "./pages/ListingPage";
const MessagesPage = lazy(() => import("./pages/MessagesPage").then(module => ({default:module.MessagesPage})));
import { SearchPage } from "./pages/SearchPage";
import { AboutPage, ContactPage, PrivacyPage, RulesPage } from "./pages/StaticPages";

const STAFF = ["MODERATOR", "ADMIN", "SUPER_ADMIN"];

function Guard({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullSpinner />;
  if (!user) return <Navigate to={`/giris?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  return children;
}

function AdminGuard({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullSpinner />;
  if (!user) return <Navigate to="/admin/giris" replace />;
  if (!STAFF.includes(user.role || "")) return <Navigate to="/admin/giris?icaze=yox" replace />;
  return children;
}

const MobilePreview=lazy(()=>import("./pages/MobilePreview"));
export function App() {
  return (
    <Suspense fallback={<FullSpinner />}><Routes>
      <Route path="mobil-test" element={<MobilePreview/>}/>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="magazalar" element={<Directory/>}/>
        <Route path="destek" element={<Guard><Support/></Guard>}/>
        <Route path="axtaris" element={<SearchPage />} />
        <Route path="kateqoriya/:slug" element={<SearchPage />} />
        <Route path="elan/:slug" element={<ListingPage />} />
        <Route path="magaza/:handle" element={<SellerPage />} />
        <Route path="istifadeci/:id" element={<SellerPage />} />
        <Route path="giris" element={<LoginPage />} />
        <Route path="qeydiyyat" element={<RegisterPage />} />
        <Route path="sifre-unutdum" element={<ForgotPage />} />
        <Route path="sifre-yenile" element={<ResetPage />} />
        <Route path="email-tesdiq" element={<VerifyEmailPage />} />
        <Route path="haqqimizda" element={<AboutPage />} />
        <Route path="qaydalar" element={<RulesPage />} />
        <Route path="mexfilik" element={<PrivacyPage />} />
        <Route path="elaqe" element={<ContactPage />} />
        <Route path="favoriler" element={<Guard><FavoritesPage /></Guard>} />
        <Route path="bildirisler" element={<Guard><NotificationsPage /></Guard>} />
        <Route path="mesajlar" element={<Guard><MessagesPage /></Guard>} />
        <Route path="mesajlar/:id" element={<Guard><MessagesPage /></Guard>} />
        <Route path="hesab" element={<Guard><AccountPage /></Guard>} />
        <Route path="elan-yerlesdir" element={<Guard><CreateListingPage /></Guard>} />
        <Route path="elan/:slug/redakte" element={<Guard><CreateListingPage /></Guard>} />
        <Route path="*" element={<div className="card mx-auto max-w-xl px-6 py-16 text-center"><Seo title="Tapılmadı" /><p className="text-8xl font-black text-brand-700">404</p><h1 className="my-6 text-2xl font-bold">Səhifə tapılmadı</h1><a href="/" className="inline-block rounded-full bg-brand-700 px-6 py-3 font-bold text-white">Ana səhifəyə qayıt</a></div>} />
      </Route>
      <Route path="admin/giris" element={<AdminLoginPage />} />
      <Route path="admin" element={<AdminGuard><AdminLayout /></AdminGuard>}>
        <Route path="destek" element={<Support admin/>}/>
        <Route index element={<AdminDashboard />} />
        <Route path="istifadeciler" element={<People key="users" view="users"/>} />
        <Route path="heyet" element={<People key="staff" view="staff"/>} />
        <Route path="maliyye" element={<Finance/>} />
        <Route path="magazalar" element={<People key="stores" view="stores"/>} />
        <Route path="tehlukesizlik" element={<Security/>} />
        <Route path="istifadeciler/:id" element={<AdminUserDetailPage />} />
        <Route path="elanlar" element={<AdminListingsPage />} />
        <Route path="kateqoriyalar" element={<AdminCategoriesPage />} />
        <Route path="seherler" element={<AdminCitiesPage />} />
        <Route path="bannerler" element={<AdminBannersPage />} />
        <Route path="sikayetler" element={<AdminReportsPage />} />
        <Route path="reyler" element={<AdminReviewsPage />} />
        <Route path="yazismalar" element={<AdminConversationsPage />} />
        <Route path="yazismalar/:id" element={<AdminConversationsPage />} />
        <Route path="teklifler" element={<AdminOffersPage />} />
        <Route path="jurnal" element={<AdminAuditPage />} />
        <Route path="tenzimlemeler" element={<AdminSettingsPage />} />
      </Route>
    </Routes></Suspense>
  );
}

