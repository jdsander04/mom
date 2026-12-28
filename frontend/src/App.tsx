import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { CssBaseline, ThemeProvider } from '@mui/material'
import { theme } from './theme'
import NotifyProvider from './components/common/NotifyProvider'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { CartProvider } from './contexts/CartContext'
import Layout from './components/layout/Layout'
import Login from './components/auth/Login'
import LandingPage from './components/pages/LandingPage'
import HomePage from './components/pages/HomePage'
import RecipeLibrary from './components/pages/RecipeLibrary'
import Cart from './components/pages/Cart'
import MealPlanner from './components/pages/MealPlanner'
import Health from './components/pages/Health'
import UserProfile from './components/pages/UserProfile'
import OrderHistory from './components/pages/OrderHistory'
import ShoppingList from './components/pages/ShoppingList'
import Pantry from './components/pages/Pantry'
import ResetPassword from './components/auth/ResetPassword'
import AuthorizeApp from './components/auth/AuthorizeApp'

/** Keeps the request from a connecting app while the user logs in. */
function LoginFirst() {
  const { pathname, search } = useLocation();
  sessionStorage.setItem('returnTo', pathname + search);
  return <Navigate to="/login" replace />;
}

/** Where to go once logged in: back to a connecting app's request, or home. */
function AfterLogin() {
  const to = sessionStorage.getItem('returnTo');
  return <Navigate to={to?.startsWith('/oauth/') ? to : '/'} replace />;
}

function AppContent() {
  const { isAuthenticated } = useAuth();

  if (!isAuthenticated) {
    return (
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<Login />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/oauth/authorize" element={<LoginFirst />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  // Outside the layout: a single question, nothing to wander off to.
  return (
    <CartProvider>
      <Routes>
        <Route path="/oauth/authorize" element={<AuthorizeApp />} />
        <Route path="/login" element={<AfterLogin />} />
        <Route path="*" element={<Layout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/recipes" element={<RecipeLibrary />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/shop" element={<ShoppingList />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/pantry" element={<Pantry />} />
          <Route path="/planner" element={<MealPlanner />} />
          <Route path="/health" element={<Health />} />
          <Route path="/profile" element={<UserProfile />} />
          <Route path="/order-history" element={<OrderHistory />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>} />
      </Routes>
    </CartProvider>
  );
}

function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <NotifyProvider>
        <AuthProvider>
          <Router>
            <AppContent />
          </Router>
        </AuthProvider>
      </NotifyProvider>
    </ThemeProvider>
  )
}

export default App
