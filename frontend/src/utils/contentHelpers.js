import Computer from '@mui/icons-material/Computer';
import EmojiObjects from '@mui/icons-material/EmojiObjects';
import Groups from '@mui/icons-material/Groups';
import Language from '@mui/icons-material/Language';
import People from '@mui/icons-material/People';
import Psychology from '@mui/icons-material/Psychology';
import School from '@mui/icons-material/School';
import Security from '@mui/icons-material/Security';
import Speed from '@mui/icons-material/Speed';
import Star from '@mui/icons-material/Star';
import TrendingUp from '@mui/icons-material/TrendingUp';
import Verified from '@mui/icons-material/Verified';
import HelpOutline from '@mui/icons-material/HelpOutline';

const ICONS = {
  Computer,
  EmojiObjects,
  Groups,
  Language,
  People,
  Psychology,
  School,
  Security,
  Speed,
  Star,
  TrendingUp,
  Verified,
};

export const renderIcon = iconName => {
  const IconComponent =
    ICONS[iconName]
    || HelpOutline;

  return (
    <IconComponent fontSize="large" />
  );
};

export const getCurrentLang = i18n =>
  i18n.language === 'ar'
    ? 'ar'
    : i18n.language === 'fr'
      ? 'fr'
      : 'en';

export const getLocalizedContent = (
  content,
  lang,
  fallback = ''
) =>
  content?.[lang]
  || content?.en
  || fallback;
