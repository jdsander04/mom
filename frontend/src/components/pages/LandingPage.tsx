import { Box, Button, Container, Stack, Typography } from '@mui/material';
import { Link } from 'react-router-dom';
import momCartImage from '../../assets/mom-cart.png';

const LandingPage = () => (
  <Container maxWidth="sm" sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', justifyContent: 'center', py: 4, textAlign: 'center' }}>
    <Box component="img" src={momCartImage} alt="" sx={{ height: 64, width: 'auto', mx: 'auto', mb: 2, filter: 'brightness(0)' }} />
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
