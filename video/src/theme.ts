import {loadFont as loadFraunces} from '@remotion/google-fonts/Fraunces';
import {loadFont as loadInter} from '@remotion/google-fonts/Inter';

const fraunces = loadFraunces('normal', {weights: ['600', '700'], subsets: ['latin']});
const inter = loadInter('normal', {weights: ['400', '500', '600'], subsets: ['latin']});

export const fonts = {
  display: fraunces.fontFamily,
  body: inter.fontFamily,
};

export const colors = {
  bg: '#120e16',
  ink: '#f7ecdb',
  muted: '#cdbca6',
  amber: '#f4b860',
  ember: '#e7894a',
  teal: '#79f0d6',
  line: 'rgba(255, 214, 150, 0.22)',
};
