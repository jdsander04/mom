import { useState } from 'react';
import type { ReactNode } from 'react';
import { AppBar, Box, Container, Drawer, IconButton, Toolbar, Typography, useMediaQuery } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { CalendarMonth, Checklist, HealthAndSafety, History, Home, Kitchen, Menu, MenuBook, ShoppingCart } from '@mui/icons-material';
import SideBar from '../SideBar';
import { DEEP_GREEN } from '../../../theme';

const NAV_ITEMS = [
  { label: 'Home', href: '/', icon: <Home /> },
  { label: 'Recipes', href: '/recipes', icon: <MenuBook /> },
  { label: 'Cart', href: '/cart', icon: <ShoppingCart /> },
  { label: 'Shopping list', href: '/shop', icon: <Checklist /> },
  { label: 'Pantry', href: '/pantry', icon: <Kitchen /> },
  { label: 'Meal planner', href: '/planner', icon: <CalendarMonth /> },
  { label: 'Health and budget', href: '/health', icon: <HealthAndSafety /> },
  { label: 'Order history', href: '/order-history', icon: <History /> },
];

const DRAWER_WIDTH = 248;
const COLLAPSED_WIDTH = 72;

const Layout = ({ children }: { children: ReactNode }) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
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
          <AppBar position="fixed" sx={{ bgcolor: DEEP_GREEN, color: '#fff' }}>
            <Toolbar variant="dense">
              <IconButton edge="start" color="inherit" aria-label="Open navigation" onClick={() => setMobileOpen(true)} sx={{ mr: 1 }}>
                <Menu />
              </IconButton>
              <Typography variant="h3" component="span">
                Mom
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
        <Container maxWidth="md" sx={{ py: { xs: 2, md: 3 } }}>
          {children}
        </Container>
      </Box>
    </Box>
  );
};

export default Layout;
