import { useState } from 'react';
import type { ReactNode } from 'react';
import { AppBar, Box, Container, Drawer, IconButton, Toolbar, Typography, useMediaQuery } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useLocation } from 'react-router-dom';
import { CalendarMonth, Checklist, HealthAndSafety, History, Home, Kitchen, Menu, MenuBook, ShoppingCart } from '@mui/icons-material';
import SideBar from '../SideBar';

const NAV_ITEMS = [
  { label: 'Home', href: '/', icon: <Home /> },
  { label: 'Recipe Library', href: '/recipes', icon: <MenuBook /> },
  { label: 'Cart', href: '/cart', icon: <ShoppingCart /> },
  { label: 'Shopping List', href: '/shop', icon: <Checklist /> },
  { label: 'Pantry', href: '/pantry', icon: <Kitchen /> },
  { label: 'Meal Planner', href: '/planner', icon: <CalendarMonth /> },
  { label: 'Health and Budgeting', href: '/health', icon: <HealthAndSafety /> },
  { label: 'Order History', href: '/order-history', icon: <History /> },
];

const FULL_WIDTH_ROUTES = ['/cart', '/planner'];

const DRAWER_WIDTH = 248;
const COLLAPSED_WIDTH = 72;

const Layout = ({ children }: { children: ReactNode }) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const { pathname } = useLocation();
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'), { noSsr: true });
  const width = isDesktop && collapsed ? COLLAPSED_WIDTH : DRAWER_WIDTH;
  const paper = { width, boxSizing: 'border-box', overflowX: 'hidden' } as const;

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      {isDesktop ? (
        <Drawer variant="permanent" sx={{ width, flexShrink: 0, '& .MuiDrawer-paper': paper }}>
          <SideBar navItems={NAV_ITEMS} collapsed={collapsed} onToggleCollapsed={() => setCollapsed((c) => !c)} />
        </Drawer>
      ) : (
        <>
          <AppBar position="fixed" sx={{ borderBottom: 1, borderColor: 'divider' }}>
            <Toolbar variant="dense">
              <IconButton edge="start" aria-label="Open navigation" onClick={() => setMobileOpen(true)} sx={{ mr: 1 }}>
                <Menu />
              </IconButton>
              <Typography variant="h3" component="span">
                {NAV_ITEMS.find((item) => item.href === pathname)?.label ?? 'Mom'}
              </Typography>
            </Toolbar>
          </AppBar>
          <Drawer open={mobileOpen} onClose={() => setMobileOpen(false)} sx={{ '& .MuiDrawer-paper': paper }}>
            <SideBar navItems={NAV_ITEMS} onNavigate={() => setMobileOpen(false)} />
          </Drawer>
        </>
      )}
      <Box component="main" sx={{ flexGrow: 1, minWidth: 0 }}>
        {!isDesktop && <Toolbar variant="dense" />}
        <Container maxWidth={FULL_WIDTH_ROUTES.includes(pathname) ? false : 'lg'} sx={{ py: { xs: 2, md: 3 } }}>
          {children}
        </Container>
      </Box>
    </Box>
  );
};

export default Layout;
