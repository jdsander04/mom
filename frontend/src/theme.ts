import { alpha, createTheme } from '@mui/material/styles';

const green = '#2e7d32';
const divider = '#e3e6e8';

export const theme = createTheme({
  palette: {
    primary: { main: green, dark: '#1b5e20', light: '#4caf50', contrastText: '#fff' },
    secondary: { main: '#52606d' },
    background: { default: '#f8f9fa', paper: '#fff' },
    text: { primary: '#1f2933', secondary: '#5f6b76' },
    divider,
  },
  spacing: 8,
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: "'Lexend', system-ui, sans-serif",
    h1: { fontSize: '1.75rem', fontWeight: 600, lineHeight: 1.25 },
    h2: { fontSize: '1.375rem', fontWeight: 600, lineHeight: 1.3 },
    h3: { fontSize: '1.125rem', fontWeight: 600, lineHeight: 1.4 },
    h4: { fontSize: '1rem', fontWeight: 600 },
    h5: { fontSize: '1rem', fontWeight: 600 },
    h6: { fontSize: '1rem', fontWeight: 600 },
    subtitle1: { fontWeight: 500 },
    subtitle2: { fontWeight: 600 },
    button: { textTransform: 'none', fontWeight: 500 },
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiCard: { defaultProps: { variant: 'outlined' } },
    MuiTextField: { defaultProps: { size: 'small' } },
    MuiFormControl: { defaultProps: { size: 'small' } },
    MuiAppBar: { defaultProps: { elevation: 0, color: 'inherit' } },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 12 } } },
    MuiDialogTitle: { styleOverrides: { root: { fontSize: '1.125rem', fontWeight: 600 } } },
    MuiDialogActions: { styleOverrides: { root: { padding: '12px 24px 16px' } } },
    MuiListItemButton: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          '&.Mui-selected, &.Mui-selected:hover': {
            backgroundColor: alpha(green, 0.1),
            color: '#1b5e20',
          },
        },
      },
    },
  },
});
