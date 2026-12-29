/** Tabler icons that statuses may use, as raw SVG so the 3D board can draw them too. */
import bolt from '@tabler/icons/outline/bolt.svg?raw';
import crown from '@tabler/icons/filled/crown.svg?raw';
import droplet from '@tabler/icons/outline/droplet.svg?raw';
import eyeOff from '@tabler/icons/outline/eye-off.svg?raw';
import flame from '@tabler/icons/outline/flame.svg?raw';
import heart from '@tabler/icons/outline/heart.svg?raw';
import moon from '@tabler/icons/outline/moon.svg?raw';
import shoe from '@tabler/icons/outline/shoe.svg?raw';
import target from '@tabler/icons/outline/target.svg?raw';
import shieldCheck from '@tabler/icons/outline/shield-check.svg?raw';
import shieldOff from '@tabler/icons/outline/shield-off.svg?raw';
import skull from '@tabler/icons/outline/skull.svg?raw';
import snowflake from '@tabler/icons/outline/snowflake.svg?raw';
import star from '@tabler/icons/outline/star.svg?raw';
import sword from '@tabler/icons/outline/sword.svg?raw';

export const STATUS_ICONS: Record<string, string> = {
  droplet,
  flame,
  'shield-off': shieldOff,
  'shield-check': shieldCheck,
  bolt,
  snowflake,
  moon,
  skull,
  star,
  heart,
  sword,
  'eye-off': eyeOff,
};

export const iconUrl = (name: string, color = '#ffffff') => {
  // the crown marks kings, the shoe and target are a card's move and reach: no statuses
  const svg = STATUS_ICONS[name] ?? { crown, shoe, target }[name] ?? STATUS_ICONS.star;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/currentColor/g, color))}`;
};
