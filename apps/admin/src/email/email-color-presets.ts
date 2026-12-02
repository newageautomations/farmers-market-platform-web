import type { EmailColorKey } from '@market/api';
import {
  dashboardPaletteDefaults,
  dashboardPalettePresets,
  type DashboardPalette,
} from '@market/theme';

export type EmailColorPreset = {
  id: string;
  label: string;
  palette: Record<EmailColorKey, string>;
};

/**
 * Maps an admin shell (dashboard) palette onto the eight email color slots, so
 * the email color themes stay in step with Settings › Dashboard colors.
 */
function fromDashboard(
  palette: DashboardPalette,
): Record<EmailColorKey, string> {
  const upper = (color: string) => color.toUpperCase();
  return {
    background: upper(palette.background),
    content: upper(palette.surface),
    text: upper(palette.secondary),
    accent: upper(palette.primary),
    buttonBackground: upper(palette.primary),
    buttonText: '#FFFFFF',
    footerBackground: upper(palette.background),
    footerText: upper(palette.secondary),
  };
}

/** Color themes for the email editor's Colors panel: the admin shell's palettes plus email-only ones. */
export const emailColorPresets: readonly EmailColorPreset[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    palette: fromDashboard(dashboardPaletteDefaults),
  },
  ...dashboardPalettePresets.map(({ id, label, palette }) => ({
    id,
    label,
    palette: fromDashboard(palette),
  })),
  {
    id: 'sunflower',
    label: 'Sunflower',
    palette: {
      background: '#FBF6E9',
      content: '#FFFFFF',
      text: '#3A3222',
      accent: '#C98A16',
      buttonBackground: '#8A5A00',
      buttonText: '#FFFFFF',
      footerBackground: '#F3EAD3',
      footerText: '#4D4330',
    },
  },
  {
    id: 'berry',
    label: 'Berry',
    palette: {
      background: '#F9F1F4',
      content: '#FFFFFF',
      text: '#3B2430',
      accent: '#A8325E',
      buttonBackground: '#8E2450',
      buttonText: '#FFFFFF',
      footerBackground: '#F2E3E9',
      footerText: '#5A3A48',
    },
  },
  {
    id: 'sage',
    label: 'Sage',
    palette: {
      background: '#F1F5EF',
      content: '#FFFFFF',
      text: '#2C3A2E',
      accent: '#6E8F5E',
      buttonBackground: '#4F6E43',
      buttonText: '#FFFFFF',
      footerBackground: '#E4ECDF',
      footerText: '#3E4F40',
    },
  },
  {
    id: 'citrus',
    label: 'Citrus',
    palette: {
      background: '#FFF7EE',
      content: '#FFFFFF',
      text: '#3A2A1C',
      accent: '#E0781F',
      buttonBackground: '#B5530F',
      buttonText: '#FFFFFF',
      footerBackground: '#FBE7D3',
      footerText: '#5A4330',
    },
  },
  {
    id: 'midnight',
    label: 'Midnight',
    palette: {
      background: '#1E2430',
      content: '#FFFFFF',
      text: '#222831',
      accent: '#3F6FB5',
      buttonBackground: '#2C4F86',
      buttonText: '#FFFFFF',
      footerBackground: '#1E2430',
      footerText: '#D8DEE8',
    },
  },
];
