export const sources = [
  { name: 'Devfolio', url: 'https://devfolio.co/hackathons', domain: 'devfolio.co' },
  { name: 'Unstop', url: 'https://unstop.com/hackathons', domain: 'unstop.com' },
  { name: 'Luma', url: 'https://luma.com/discover', domain: 'luma.com', alias: 'lu.ma' },
  { name: 'Major League Hacking', url: 'https://www.mlh.com/', domain: 'mlh.com' },
  { name: 'Google Developer Groups', url: 'https://gdg.community.dev/events/', domain: 'gdg.community.dev' },
  { name: 'HackerEarth Community', url: 'https://www.hackerearth.com/challenges/', domain: 'hackerearth.com' },
  { name: 'Techsnap', domain: 'techsnap.in', cityPath: city => '/hackathons/city/' + (city === 'bengaluru' ? 'bangalore' : city) },
  { name: 'Tech Events India', domain: 'events.heapheaphurray.com', cityPath: city => '/' + city + '/hackathons' },
  { name: 'Jamao', domain: 'jamao.in', cityPath: city => '/' + city + '/hackathons' },
  { name: 'Hackathonmaxxing', domain: 'www.hackathonmaxxing.com', cityPath: city => '/' + city }
];

export function cityPage(source, cityName) {
  const city = cityName.normalize('NFKD').toLowerCase().replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return city && source.cityPath ? 'https://' + source.domain + source.cityPath(city) : '';
}
