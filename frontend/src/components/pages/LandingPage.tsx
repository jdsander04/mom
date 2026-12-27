import { useState } from 'react';
import { Box, Button, Checkbox, Container, FormControlLabel, Stack, Typography } from '@mui/material';
import { ShoppingCart } from '@mui/icons-material';
import { Link } from 'react-router-dom';
import foodImage from '../../assets/AdobeStock_307109106.jpeg';
import recipeCardImage from '../../assets/hand-written-recipes-card.jpeg';

const FEATURES = [
  ['One recipe library', 'Import from a website or a photo of a recipe card, or type it in. Tag, filter and find it again.'],
  ['Meal planning', 'Plan breakfast, lunch, dinner and snacks, then add a day or a whole week to the cart.'],
  ['Shopping lists', 'Ingredients are combined and grouped by aisle. Skip what is in your pantry, or send the list to Instacart.'],
  ['Cooking mode', 'Large, step-by-step instructions with timers, made for reading from across the kitchen.'],
  ['Shared households', 'Cook from the same recipes, plan and cart as the people you live with.'],
  ['AI assistants', 'Connect your own assistant to search recipes, plan meals and build the list for you.'],
];

const STEPS = [
  { title: 'Add a recipe', text: 'Paste a link or photograph a handwritten card or cookbook page.' },
  { title: 'Check it over', text: 'The ingredients and steps are read for you. Correct anything before you cook.' },
  { title: 'Plan and shop', text: 'Put it on the calendar and your shopping list builds itself.' },
];

// Sample data for the hero demo: [aisle, ingredient, quantity, unit]
const DINNERS: { name: string; items: [string, string, number, string][] }[] = [
  { name: 'Tomato soup', items: [['Produce', 'Onions', 1, ''], ['Produce', 'Garlic cloves', 2, ''], ['Canned & Jarred', 'Tomato sauce', 2, 'cans']] },
  { name: 'Chicken tacos', items: [['Meat & Seafood', 'Chicken thighs', 1, 'lb'], ['Produce', 'Onions', 1, ''], ['Bakery', 'Tortillas', 8, '']] },
  { name: 'Garden frittata', items: [['Dairy & Eggs', 'Eggs', 6, ''], ['Produce', 'Onions', 1, ''], ['Produce', 'Garlic cloves', 1, '']] },
];

const signUp = { to: '/login', state: { initialMode: 'signup' } };
const logIn = { to: '/login', state: { initialMode: 'login' } };

const DEEP_GREEN = '#173d22';
const RULE = '#d5e3ee';
const onGreen = { bgcolor: '#fff', color: DEEP_GREEN, '&:hover': { bgcolor: '#e8f3e9' } };

const Brand = ({ color = 'primary.main' }: { color?: string }) => (
  <Stack direction="row" spacing={1} alignItems="center" sx={{ color }}>
    <ShoppingCart />
    <Typography variant="h2" component="span">Mom</Typography>
  </Stack>
);

// A recipe index card: pick dinners and see their ingredients merge into one list.
const ListDemo = () => {
  const [picked, setPicked] = useState([0, 1]);
  const aisles = new Map<string, Map<string, { quantity: number; unit: string }>>();
  picked.flatMap((i) => DINNERS[i].items).forEach(([aisle, name, quantity, unit]) => {
    const rows = aisles.get(aisle) ?? new Map();
    rows.set(name, { quantity: (rows.get(name)?.quantity ?? 0) + quantity, unit });
    aisles.set(aisle, rows);
  });

  return (
    <Box sx={{ bgcolor: '#fff', color: 'text.primary', borderRadius: 1.5, boxShadow: '0 24px 48px rgba(0,0,0,0.3)', overflow: 'hidden' }}>
      <Box sx={{ px: 3, pt: 2.5, pb: 1.5, borderBottom: '2px solid #d9706a' }}>
        <Typography variant="h3" component="h2">Try it: what's for dinner?</Typography>
        <Stack direction="row" flexWrap="wrap" columnGap={1}>
          {DINNERS.map((dinner, i) => (
            <FormControlLabel key={dinner.name} label={dinner.name} slotProps={{ typography: { variant: 'body2' } }}
              control={<Checkbox size="small" checked={picked.includes(i)}
                onChange={() => setPicked((now) => now.includes(i) ? now.filter((p) => p !== i) : [...now, i])} />} />
          ))}
        </Stack>
      </Box>
      <Box aria-live="polite" sx={{ px: 3, pb: 2, minHeight: 352, backgroundImage: `repeating-linear-gradient(transparent 0 31px, ${RULE} 31px 32px)` }}>
        {aisles.size === 0 && <Typography variant="body2" sx={{ lineHeight: '32px' }}>Tick a dinner to start your list.</Typography>}
        {[...aisles].map(([aisle, rows]) => (
          <Box key={aisle}>
            <Typography variant="subtitle2" color="primary.dark" sx={{ lineHeight: '32px' }}>{aisle}</Typography>
            {[...rows].map(([name, { quantity, unit }]) => (
              <Stack key={name} direction="row" justifyContent="space-between">
                <Typography variant="body2" sx={{ lineHeight: '32px' }}>{name}</Typography>
                <Typography variant="body2" sx={{ lineHeight: '32px' }}>{quantity} {unit}</Typography>
              </Stack>
            ))}
          </Box>
        ))}
      </Box>
    </Box>
  );
};

const columns = { display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }, gap: { xs: 5, md: 10 } };

const LandingPage = () => (
  <Box sx={{ minHeight: '100vh', bgcolor: 'background.paper' }}>
    <Box sx={{ bgcolor: DEEP_GREEN, color: '#fff', '& .Mui-focusVisible': { outline: '2px solid currentColor', outlineOffset: 2 } }}>
      <Container component="header" maxWidth="lg" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', py: 2 }}>
        <Brand color="#fff" />
        <Stack direction="row" spacing={1}>
          <Button component={Link} {...logIn} color="inherit">Log in</Button>
          <Button component={Link} {...signUp} variant="contained" sx={onGreen}>Sign up</Button>
        </Stack>
      </Container>
      <Container maxWidth="lg" sx={{ ...columns, alignItems: 'center', pt: { xs: 4, md: 6 }, pb: { xs: 6, md: 10 } }}>
        <Box>
          <Typography variant="h1" sx={{ fontSize: { xs: '2.5rem', md: '3.75rem' }, lineHeight: 1.1, letterSpacing: '-0.02em', textWrap: 'balance', mb: 3 }}>
            All your recipes, in one place
          </Typography>
          <Typography sx={{ fontSize: '1.25rem', lineHeight: 1.6, opacity: 0.85, mb: 4, maxWidth: 440 }}>
            Keep the family recipes, plan the week and shop from one list.
          </Typography>
          <Button component={Link} {...signUp} variant="contained" size="large" sx={{ ...onGreen, px: 4, py: 1.5 }}>Get started free</Button>
        </Box>
        <ListDemo />
      </Container>
    </Box>

    <Box component="main">
      <Container maxWidth="lg" sx={{ ...columns, alignItems: 'center', py: { xs: 6, md: 12 } }}>
        <Box component="img" src={recipeCardImage} alt="Handwritten recipe cards" loading="lazy"
          sx={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 1.5, display: 'block', boxShadow: '0 16px 40px rgba(31,41,51,0.18)' }} />
        <Box>
          <Typography variant="h1" component="h2" sx={{ fontSize: { md: '2.25rem' }, textWrap: 'balance', mb: 4 }}>From recipe card to dinner table</Typography>
          <Stack spacing={3} component="ol" sx={{ listStyle: 'none', p: 0, m: 0 }}>
            {STEPS.map((step, index) => (
              <Stack key={step.title} component="li" direction="row" spacing={2}>
                <Box aria-hidden sx={{ width: 32, height: 32, flexShrink: 0, borderRadius: '50%', bgcolor: 'primary.main', color: 'primary.contrastText', display: 'grid', placeItems: 'center', typography: 'subtitle2' }}>
                  {index + 1}
                </Box>
                <Box>
                  <Typography variant="h3" sx={{ mb: 0.5 }}>{step.title}</Typography>
                  <Typography color="text.secondary">{step.text}</Typography>
                </Box>
              </Stack>
            ))}
          </Stack>
        </Box>
      </Container>

      <Box sx={{ bgcolor: 'background.default', py: { xs: 6, md: 10 } }}>
        <Container maxWidth="lg">
          <Typography variant="h1" component="h2" sx={{ fontSize: { md: '2.25rem' }, mb: 4 }}>Everything for the week's cooking</Typography>
          <Box component="dl" sx={{ ...columns, gap: 0, columnGap: { md: 10 }, m: 0 }}>
            {FEATURES.map(([title, text]) => (
              <Box key={title} sx={{ borderTop: 1, borderColor: 'divider', py: 3 }}>
                <Typography variant="h3" component="dt" sx={{ mb: 0.5 }}>{title}</Typography>
                <Typography component="dd" color="text.secondary" sx={{ m: 0, maxWidth: 480 }}>{text}</Typography>
              </Box>
            ))}
          </Box>
        </Container>
      </Box>

      <Box sx={{ color: '#fff', textAlign: 'center', py: { xs: 8, md: 14 }, px: 2, backgroundImage: `linear-gradient(rgba(13,34,19,0.78), rgba(13,34,19,0.78)), url(${foodImage})`, backgroundSize: 'cover', backgroundPosition: 'center' }}>
        <Typography variant="h1" component="h2" sx={{ fontSize: { xs: '2rem', md: '2.75rem' }, mb: 1 }}>Start your recipe box</Typography>
        <Typography sx={{ fontSize: '1.125rem', mb: 4 }}>Free to use.</Typography>
        <Button component={Link} {...signUp} variant="contained" size="large" sx={{ ...onGreen, px: 4, py: 1.5 }}>Create an account</Button>
      </Box>
    </Box>

    <Container component="footer" maxWidth="lg" sx={{ py: 3 }}>
      <Brand />
    </Container>
  </Box>
);

export default LandingPage;
