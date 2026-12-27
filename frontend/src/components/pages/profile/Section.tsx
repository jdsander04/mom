import type { ReactNode } from 'react';
import { Card, CardContent, Typography } from '@mui/material';

const Section = ({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) => (
  <Card component="section">
    <CardContent sx={{ p: 3, '&:last-child': { pb: 3 } }}>
      <Typography variant="h3" component="h2" sx={{ mb: description ? 0.5 : 2 }}>{title}</Typography>
      {description && <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{description}</Typography>}
      {children}
    </CardContent>
  </Card>
);

export default Section;
