import * as Location from 'expo-location';
import { useRef, useState } from 'react';
import type { MapPoint } from '../components/StationMapCanvas';

export function useCurrentPosition() {
  const [location, setLocation] = useState<MapPoint>();
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  const active = useRef(false);

  async function locate() {
    if (active.current) return;
    active.current = true;
    setLocating(true);
    setLocationError('');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setLocationError('Chưa được cấp quyền vị trí. Bạn vẫn có thể chọn trạm trên bản đồ.');
        return;
      }
      if (!(await Location.hasServicesEnabledAsync())) {
        setLocationError('Hãy bật dịch vụ vị trí trên thiết bị và thử lại.');
        return;
      }
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLocation([coords.longitude, coords.latitude]);
    } catch {
      setLocationError('Không lấy được vị trí hiện tại.');
    } finally {
      active.current = false;
      setLocating(false);
    }
  }

  return { location, locationError, locating, locate };
}
