import type { ReactNode } from 'react';
import { Box, Card, CardContent, Stack, Typography } from '@mui/material';
import { Link } from 'react-router-dom';
import momCartImage from '../../assets/mom-cart.png';

/** Centered card used by the signed-out forms. */
const AuthShell = ({ title, children }: { title: string; children: ReactNode }) => (
  <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, p: 2 }}>
    <Stack component={Link} to="/" direction="row" spacing={1} alignItems="center" sx={{ textDecoration: 'none', color: 'primary.main' }}>
      <Box component="img" src={momCartImage} alt="" sx={{ height: 40, filter: 'brightness(0)' }} />
      <Typography variant="h1" component="span">Mom</Typography>
    </Stack>
    <Card sx={{ width: '100%', maxWidth: 400 }}>
      <CardContent sx={{ p: 3, '&:last-child': { pb: 3 } }}>
        <Typography variant="h2" component="h1" sx={{ mb: 2 }}>{title}</Typography>
        {children}
      </CardContent>
    </Card>
  </Box>
);

export default AuthShell;
