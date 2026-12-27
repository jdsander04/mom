import type { ReactNode } from 'react';
import { Box, Typography } from '@mui/material';
import { DEEP_GREEN, onGreen } from '../../theme';

// Header actions sit on the dark banner, so they invert.
const actionStyles = {
  display: 'flex', flexWrap: 'wrap', gap: 1,
  '& .MuiButton-root': { color: '#fff', borderColor: 'rgba(255,255,255,0.5)' },
  '& .MuiButton-contained': onGreen,
  '& .MuiToggleButtonGroup-root': { bgcolor: '#fff' },
  '& .Mui-focusVisible': { outline: '2px solid #fff', outlineOffset: 2 },
};

interface PageHeaderProps {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}

const PageHeader = ({ title, subtitle, actions }: PageHeaderProps) => (
  <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 2, mb: 3, p: { xs: 2.5, md: 4 }, borderRadius: 1.5, bgcolor: DEEP_GREEN, color: '#fff' }}>
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="h1">{title}</Typography>
      {subtitle && <Typography variant="body2" sx={{ mt: 0.5, opacity: 0.85 }}>{subtitle}</Typography>}
    </Box>
    {actions && <Box sx={actionStyles}>{actions}</Box>}
  </Box>
);

export default PageHeader;
