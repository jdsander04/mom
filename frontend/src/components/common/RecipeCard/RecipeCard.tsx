import { Box, Card, CardActionArea, IconButton, Typography } from '@mui/material';
import { OpenInNew, Restaurant, WarningAmber } from '@mui/icons-material';

interface RecipeCardProps {
  title: string;
  subtitle?: string;
  image: string;
  calories: number;
  servings: number;
  onClick: () => void;
  sourceUrl?: string;
  warnings?: string[];
}

const clamp = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' };
const thumbnail = { width: 88, height: 88, borderRadius: 1, objectFit: 'cover', flexShrink: 0 };

const RecipeCard = ({ title, subtitle, image, calories, servings, onClick, sourceUrl, warnings }: RecipeCardProps) => (
  <Card sx={{ position: 'relative' }}>
    <CardActionArea onClick={onClick} sx={{ display: 'flex', justifyContent: 'flex-start', gap: 2, p: 1.5, pr: sourceUrl ? 5 : 1.5, height: '100%' }}>
      {image ? (
        <Box component="img" src={image} alt="" sx={thumbnail} />
      ) : (
        <Box sx={{ ...thumbnail, display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: 'action.hover', color: 'text.disabled' }}>
          <Restaurant />
        </Box>
      )}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="subtitle2" sx={clamp}>{title}</Typography>
        {subtitle && <Typography variant="body2" color="text.secondary" sx={clamp}>{subtitle}</Typography>}
        {!!warnings?.length && (
          <Typography variant="caption" sx={{ display: 'flex', gap: 0.5, color: 'warning.dark' }}>
            <WarningAmber fontSize="inherit" />
            {warnings.join(' · ')}
          </Typography>
        )}
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {calories > 0 ? `${calories} kcal · ` : ''}Serves {servings}
        </Typography>
      </Box>
    </CardActionArea>
    {sourceUrl && (
      <IconButton
        aria-label="View source"
        size="small"
        onClick={() => window.open(sourceUrl, '_blank', 'noopener,noreferrer')}
        sx={{ position: 'absolute', top: 8, right: 8 }}
      >
        <OpenInNew fontSize="small" />
      </IconButton>
    )}
  </Card>
);

export default RecipeCard;
