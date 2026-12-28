import { Stack } from '@mui/material';
import PageHeader from '../common/PageHeader';
import ApiKeysSection from './profile/ApiKeysSection';
import ChatGPTSection from './profile/ChatGPTSection';
import ConnectedAppsSection from './profile/ConnectedAppsSection';
import AssistantNotesSection from './profile/AssistantNotesSection';
import HouseholdSection from './profile/HouseholdSection';
import PhotoSection from './profile/PhotoSection';
import PreferenceList from './profile/PreferenceList';
import Section from './profile/Section';

const UserProfile = () => (
  <Stack spacing={2}>
    <PageHeader title="Profile" />
    <PhotoSection />
    <Section title="Food preferences" description="Recipes warn when they may contain something listed here. Check ingredients yourself.">
      <Stack spacing={3}>
        <PreferenceList title="Diet" label="Add a diet" path="/diet/pref" suggestionsPath="/diet_suggestions/" />
        <PreferenceList title="Allergens" label="Add an allergen" path="/diet-rest" suggestionsPath="/ingredient_suggestions/" />
      </Stack>
    </Section>
    <HouseholdSection />
    <ChatGPTSection />
    <ConnectedAppsSection />
    <ApiKeysSection />
    <AssistantNotesSection />
  </Stack>
);

export default UserProfile;
