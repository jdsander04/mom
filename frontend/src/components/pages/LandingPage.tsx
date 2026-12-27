import { Box, Button, Card, CardContent, Container, Divider, Stack, Typography } from '@mui/material';
import { CalendarMonth, Checklist, Group, MenuBook, Restaurant, ShoppingCart, SmartToy } from '@mui/icons-material';
import { Link } from 'react-router-dom';
import foodImage from '../../assets/AdobeStock_307109106.jpeg';
import recipeCardImage from '../../assets/hand-written-recipes-card.jpeg';

const FEATURES = [
  { icon: <MenuBook />, title: 'One recipe library', text: 'Import from a website or a photo of a recipe card, or type it in. Tag, filter and find it again.' },
  { icon: <CalendarMonth />, title: 'Meal planning', text: 'Plan breakfast, lunch, dinner and snacks, then add a day or a whole week to the cart.' },
  { icon: <Checklist />, title: 'Shopping lists', text: 'Ingredients are combined and grouped by aisle. Skip what is in your pantry, or send the list to Instacart.' },
  { icon: <Restaurant />, title: 'Cooking mode', text: 'Large, step-by-step instructions with timers, made for reading from across the kitchen.' },
  { icon: <Group />, title: 'Shared households', text: 'Cook from the same recipes, plan and cart as the people you live with.' },
  { icon: <SmartToy />, title: 'Works with AI assistants', text: 'Connect your own assistant to search recipes, plan meals and build the list for you.' },
];

const STEPS = [
  { title: 'Add a recipe', text: 'Paste a link or photograph a handwritten card or cookbook page.' },
  { title: 'Check it over', text: 'The ingredients and steps are read for you. Correct anything before you cook.' },
  { title: 'Plan and shop', text: 'Put it on the calendar and your shopping list builds itself.' },
];

const signUp = { to: '/login', state: { initialMode: 'signup' } };
const logIn = { to: '/login', state: { initialMode: 'login' } };

const Brand = () => (
  <Stack direction="row" spacing={1} alignItems="center" sx={{ color: 'primary.main' }}>
    <ShoppingCart />
    <Typography variant="h2" component="span">Mom</Typography>
  </Stack>
);

const LandingPage = () => (
  <Box sx={{ minHeight: '100vh' }}>
    <Box component="header" sx={{ bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider' }}>
      <Container maxWidth="lg" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', py: 1.5 }}>
        <Brand />
        <Stack direction="row" spacing={1}>
          <Button component={Link} {...logIn}>Log in</Button>
          <Button component={Link} {...signUp} variant="contained">Sign up</Button>
        </Stack>
      </Container>
    </Box>

    <Box component="main">
      <Container maxWidth="lg" sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: { xs: 4, md: 8 }, alignItems: 'center', py: { xs: 5, md: 10 } }}>
        <Box>
          <Typography variant="h1" sx={{ fontSize: { xs: '2.25rem', md: '3rem' }, lineHeight: 1.15, mb: 2, textWrap: 'balance' }}>
            All your recipes, in one place
          </Typography>
          <Typography color="text.secondary" sx={{ fontSize: '1.125rem', mb: 4, maxWidth: 480 }}>
            Keep the family recipes, plan the week and shop from one list.
          </Typography>
          <Stack direction="row" spacing={1.5}>
            <Button component={Link} {...signUp} variant="contained" size="large">Get started free</Button>
            <Button component={Link} {...logIn} variant="outlined" size="large">Log in</Button>
          </Stack>
        </Box>
        <Box component="img" src={foodImage} alt="Home-cooked dishes on a dark table"
          sx={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 1.5, display: 'block' }} />
      </Container>

      <Box sx={{ bgcolor: 'background.paper', borderTop: 1, borderBottom: 1, borderColor: 'divider', py: { xs: 5, md: 8 } }}>
        <Container maxWidth="lg">
          <Typography variant="h1" component="h2" sx={{ mb: 4, textAlign: 'center' }}>From recipe card to dinner table</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(3, 1fr)' }, gap: 2 }}>
            {FEATURES.map((feature) => (
              <Card key={feature.title}>
                <CardContent sx={{ p: 3 }}>
                  <Box sx={{ color: 'primary.main', mb: 1.5 }}>{feature.icon}</Box>
                  <Typography variant="h3" sx={{ mb: 1 }}>{feature.title}</Typography>
                  <Typography variant="body2" color="text.secondary">{feature.text}</Typography>
                </CardContent>
              </Card>
            ))}
          </Box>
        </Container>
      </Box>

      <Container maxWidth="lg" sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: { xs: 4, md: 8 }, alignItems: 'center', py: { xs: 5, md: 8 } }}>
        <Box component="img" src={recipeCardImage} alt="Handwritten recipe cards" loading="lazy"
          sx={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 1.5, display: 'block' }} />
        <Box>
          <Typography variant="h1" component="h2" sx={{ mb: 3 }}>How it works</Typography>
          <Stack spacing={3} component="ol" sx={{ listStyle: 'none', p: 0, m: 0 }}>
            {STEPS.map((step, index) => (
              <Stack key={step.title} component="li" direction="row" spacing={2}>
                <Box sx={{ width: 32, height: 32, flexShrink: 0, borderRadius: '50%', bgcolor: 'primary.main', color: 'primary.contrastText', display: 'grid', placeItems: 'center', typography: 'subtitle2' }}>
                  {index + 1}
                </Box>
                <Box>
                  <Typography variant="h3" sx={{ mb: 0.5 }}>{step.title}</Typography>
                  <Typography variant="body2" color="text.secondary">{step.text}</Typography>
                </Box>
              </Stack>
            ))}
          </Stack>
        </Box>
      </Container>

      <Container maxWidth="lg" sx={{ pb: { xs: 5, md: 8 } }}>
        <Card sx={{ textAlign: 'center' }}>
          <CardContent sx={{ py: 5 }}>
            <Typography variant="h1" component="h2" sx={{ mb: 1 }}>Start your recipe box</Typography>
            <Typography color="text.secondary" sx={{ mb: 3 }}>Free to use.</Typography>
            <Button component={Link} {...signUp} variant="contained" size="large">Create an account</Button>
          </CardContent>
        </Card>
      </Container>
    </Box>

    <Divider />
    <Container component="footer" maxWidth="lg" sx={{ py: 3 }}>
      <Brand />
    </Container>
  </Box>
);

export default LandingPage;
