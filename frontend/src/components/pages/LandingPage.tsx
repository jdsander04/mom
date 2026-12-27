import { Button, Container, Stack, Typography } from '@mui/material';
import { Link } from 'react-router-dom';
import { ShoppingCart } from '@mui/icons-material';

const LandingPage = () => (
  <Container maxWidth="sm" sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', justifyContent: 'center', py: 4, textAlign: 'center' }}>
    <ShoppingCart color="primary" sx={{ fontSize: 64, mx: 'auto', mb: 2 }} />
    <Typography variant="h1">Mom</Typography>
    <Typography sx={{ mt: 2 }}>
      Keep your recipes in one place, plan the week’s meals and build the shopping list.
    </Typography>
    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
      Import from a website or a photo of a recipe card.
    </Typography>
    <Stack direction="row" spacing={1} justifyContent="center" sx={{ mt: 3 }}>
      <Button component={Link} to="/login" state={{ initialMode: 'signup' }} variant="contained">Sign up</Button>
      <Button component={Link} to="/login" state={{ initialMode: 'login' }} variant="outlined">Log in</Button>
    </Stack>
  </Container>
);

export default LandingPage;
