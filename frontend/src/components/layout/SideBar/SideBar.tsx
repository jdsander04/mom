import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Avatar, Box, Divider, IconButton, List, ListItemButton, ListItemIcon, ListItemText, Tooltip, Typography } from '@mui/material';
import { ChevronLeft, ChevronRight, Logout } from '@mui/icons-material';
import { DEEP_GREEN } from '../../../theme';
import { useAuth } from '../../../contexts/AuthContext';

interface NavItem {
  label: string;
  href: string;
  icon: ReactNode;
}

interface SideBarProps {
  navItems: NavItem[];
  collapsed?: boolean;
  /** Shows the collapse toggle when provided (desktop only). */
  onToggleCollapsed?: () => void;
  onNavigate?: () => void;
}

const SideBar = ({ navItems, collapsed = false, onToggleCollapsed, onNavigate }: SideBarProps) => {
  const { logout, user, avatarUrl } = useAuth();
  const { pathname } = useLocation();

  const row = (label: string, icon: ReactNode, props: object) => (
    <Tooltip key={label} title={collapsed ? label : ''} placement="right">
      <ListItemButton aria-label={label} sx={{ flexGrow: 0, gap: 1.5, px: 1.5, minHeight: 44, mb: 0.5, '&.Mui-selected, &.Mui-selected:hover': { bgcolor: '#fff', color: DEEP_GREEN } }} {...props}>
        <ListItemIcon sx={{ minWidth: 0, color: 'inherit' }}>{icon}</ListItemIcon>
        {!collapsed && <ListItemText primary={label} primaryTypographyProps={{ variant: 'body2', noWrap: true, fontWeight: 500 }} />}
      </ListItemButton>
    </Tooltip>
  );

  const linkProps = (href: string) => ({
    component: Link,
    to: href,
    selected: pathname === href,
    'aria-current': pathname === href ? ('page' as const) : undefined,
    onClick: onNavigate,
  });

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', p: 1.5, bgcolor: DEEP_GREEN, color: '#fff', '& .MuiListItemButton-root:not(.Mui-selected):hover': { bgcolor: 'rgba(255,255,255,0.1)' }, '& .Mui-focusVisible': { outline: '2px solid #fff', outlineOffset: -2 } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: collapsed ? 'center' : 'space-between', minHeight: 40, mb: 1 }}>
        {!collapsed && <Typography variant="h2" component="span" sx={{ pl: 1.5 }}>Mom</Typography>}
        {onToggleCollapsed && (
          <IconButton size="small" color="inherit" onClick={onToggleCollapsed} aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}>
            {collapsed ? <ChevronRight /> : <ChevronLeft />}
          </IconButton>
        )}
      </Box>
      <List component="nav" disablePadding sx={{ flexGrow: 1, overflowY: 'auto' }}>
        {navItems.map((item) => row(item.label, item.icon, linkProps(item.href)))}
      </List>
      <Divider sx={{ my: 1, borderColor: 'rgba(255,255,255,0.2)' }} />
      {row(
        user?.username ?? 'Profile',
        <Avatar src={avatarUrl ?? undefined} sx={{ width: 24, height: 24, fontSize: '0.75rem' }}>
          {user?.username?.slice(0, 2).toUpperCase()}
        </Avatar>,
        linkProps('/profile'),
      )}
      {row('Logout', <Logout />, { onClick: logout })}
    </Box>
  );
};

export default SideBar;
