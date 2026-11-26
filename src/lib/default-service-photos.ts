import fullWash from '../assets/service-photos/33529540.jpg?inline';
import simpleWash from '../assets/service-photos/4892130.jpg?inline';
import polishing from '../assets/service-photos/5233279.jpg?inline';
import interior from '../assets/service-photos/6872584.jpg?inline';
import coating from '../assets/service-photos/7154638.jpg?inline';
import detailing from '../assets/service-photos/14908957.jpg?inline';

export const defaultServicePhotos: Record<string, string> = {
  lavagem: fullWash,
  'lavagem-simples': simpleWash,
  polimento: polishing,
  higienizacao: interior,
  vitrificacao: coating,
  outros: detailing,
};
