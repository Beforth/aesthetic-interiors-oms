import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * Back, as a person expects it: the previous screen when there is one in this app, otherwise one level up
 * (/projects/12 -> /projects), and the home screen from a top-level page.
 */
export function useGoBack(home = '/home') {
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback(() => {
    // 'default' is the first page opened in this tab: going back would leave the app
    if (location.key !== 'default' && window.history.length > 1) {
      navigate(-1);
      return;
    }
    const parts = location.pathname.split('/').filter(Boolean);
    navigate(parts.length > 1 ? `/${parts.slice(0, -1).join('/')}` : home);
  }, [navigate, location, home]);
}

export default useGoBack;
