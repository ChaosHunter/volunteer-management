import { wgs84ToGcj02 } from './geo';

export interface MapNavLink {
  provider: 'amap' | 'baidu' | 'qq' | 'apple';
  label: string;
  url: string;
}

export function buildMapNavigationLinks(params: {
  lat: number | null;
  lng: number | null;
  location: string | null;
  city: string | null;
  title?: string;
}): MapNavLink[] {
  const placeName = params.location || params.city || params.title || '活动地点';
  const fullAddr = [params.city, params.location].filter(Boolean).join(' ') || placeName;
  const encodedName = encodeURIComponent(placeName);
  const encodedAddr = encodeURIComponent(fullAddr);

  if (params.lat !== null && params.lng !== null && Number.isFinite(params.lat) && Number.isFinite(params.lng)) {
    const gcj = wgs84ToGcj02(params.lat, params.lng);
    return [
      {
        provider: 'amap',
        label: '高德地图导航',
        url: `https://uri.amap.com/marker?position=${gcj.lng.toFixed(6)},${gcj.lat.toFixed(6)}&name=${encodedName}&coordinate=gaode&callnative=1`,
      },
      {
        provider: 'baidu',
        label: '百度地图导航',
        url: `https://api.map.baidu.com/marker?location=${params.lat.toFixed(6)},${params.lng.toFixed(6)}&title=${encodedName}&content=${encodedAddr}&output=html&coord_type=wgs84`,
      },
      {
        provider: 'qq',
        label: '腾讯地图导航',
        url: `https://apis.map.qq.com/uri/v1/marker?marker=coord:${gcj.lat.toFixed(6)},${gcj.lng.toFixed(6)};title:${encodedName};addr:${encodedAddr}&referer=activity-platform`,
      },
      {
        provider: 'apple',
        label: '系统/Apple地图',
        url: `https://maps.apple.com/?ll=${params.lat.toFixed(6)},${params.lng.toFixed(6)}&q=${encodedName}`,
      },
    ];
  }

  return [
    {
      provider: 'amap',
      label: '高德地图搜索',
      url: `https://uri.amap.com/search?keyword=${encodedAddr}&callnative=1`,
    },
    {
      provider: 'baidu',
      label: '百度地图搜索',
      url: `https://api.map.baidu.com/geocoder?address=${encodedAddr}&output=html`,
    },
    {
      provider: 'apple',
      label: '系统地图搜索',
      url: `https://maps.apple.com/?q=${encodedAddr}`,
    },
  ];
}
