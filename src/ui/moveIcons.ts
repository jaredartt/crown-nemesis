/** The white icons that can stand on a move's colour block, filled wherever Tabler has a filled one. */
import {
  IconArrowsMove, IconBoltFilled, IconBombFilled, IconBowFilled, IconButterflyFilled, IconDropletFilled, IconFeatherFilled, IconFlameFilled, IconFlowerFilled,
  IconGhostFilled, IconHeartFilled, IconLeafFilled, IconMessageChatbotFilled, IconMoonFilled, IconMountainFilled, IconPawFilled, IconShieldFilled,
  IconSkullFilled, IconSparklesFilled, IconSunFilled, IconSword, IconWandFilled, IconWind,
} from '@tabler/icons-react';

export const MOVE_ICONS = {
  sword: IconSword, bow: IconBowFilled, wand: IconWandFilled, talk: IconMessageChatbotFilled, droplet: IconDropletFilled, flame: IconFlameFilled,
  skull: IconSkullFilled, bolt: IconBoltFilled, heal: IconHeartFilled, shield: IconShieldFilled, sparkles: IconSparklesFilled, moon: IconMoonFilled,
  sun: IconSunFilled, leaf: IconLeafFilled, flower: IconFlowerFilled, feather: IconFeatherFilled, butterfly: IconButterflyFilled, paw: IconPawFilled,
  ghost: IconGhostFilled, mountain: IconMountainFilled, bomb: IconBombFilled, wind: IconWind, move: IconArrowsMove,
};

export const moveIcon = (name: string) => MOVE_ICONS[name as keyof typeof MOVE_ICONS] ?? IconSparklesFilled;
