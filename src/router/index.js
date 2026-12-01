import { createRouter, createWebHistory } from 'vue-router';
// Only import the home view statically for fastest initial load
import BrowseLocationsView from '../views/BrowseLocationsView.vue';
// All other views use lazy loading (route-level code splitting)
import { useUserStore } from '../stores/userStore.js';

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior(to, from) {
    // Note: This only affects window scroll, not custom scroll containers
    // The actual scroll is handled by the router.afterEach hook below
    
    // If navigating within the same page (only query params changed), preserve scroll
    // This handles video modals: /location/123 -> /location/123?videoId=abc
    if (to.path === from.path) {
      return false; // Don't scroll
    }
    
    // For different pages, scroll to top (applies to window AND custom containers via afterEach)
    return { top: 0 };
  },
  routes: [
    {
      path: '/',
      name: 'home',
      component: BrowseLocationsView,
    },
    {
      path: '/add-location',
      name: 'add-location',
      component: () => import('../views/AddLocationView.vue'),
      meta: { requiresAdmin: true },
    },
    {
      path: '/admin',
      name: 'admin',
      component: () => import('../views/AdminView.vue'),
      meta: { requiresAdmin: true },
    },
    {
      // Splat regression suite: frozen datasets through the standard recipe vs accepted baselines (GPU box)
      path: '/test',
      name: 'regression-test',
      component: () => import('../views/RegressionTestView.vue'),
      meta: { requiresAdmin: true },
    },
    {
      path: '/admin/diagnostics',
      name: 'admin-diagnostics',
      component: () => import('../views/AdminDiagnosticsView.vue'),
      meta: { requiresAdmin: true },
    },
    {
      path: '/admin/healthcheck',
      name: 'admin-healthcheck',
      component: () => import('../views/AdminHealthcheckView.vue'),
      meta: { requiresAdmin: true },
    },
    {
      path: '/push-test',
      name: 'push-test',
      component: () => import('../views/PushNotificationTestView.vue'),
      meta: { requiresAdmin: true },
    },
    {
      path: '/general-matching',
      name: 'general-matching',
      component: () => import('../views/GeneralMatchingView.vue'),
      meta: { requiresAdmin: true },
    },
    {
      path: '/hold-matching',
      name: 'hold-matching',
      component: () => import('../views/HoldMatchingView.vue'),
      meta: { requiresAdmin: true },
    },
    {
      path: '/browse-locations',
      redirect: '/', // Redirect old browse-locations route to root
    },
    {
      path: '/pick-location',
      name: 'pick-location',
      component: () => import('../views/LocationPickerView.vue'),
    },
    {
      path: '/location/:locationId',
      name: 'location-detail',
      component: () => import('../views/LocationDetailView.vue'),
      props: true,
    },
    {
      path: '/location/:locationId/routesettings',
      name: 'location-routesettings',
      component: () => import('../views/LocationRoutesettingsView.vue'),
      props: true,
    },
    {
      path: '/location/:locationId/edit',
      name: 'location-edit',
      component: () => import('../views/EditLocationView.vue'),
      props: true,
      meta: { requiresAdmin: true },
    },
    {
      path: '/location/:locationId/holds-server',
      name: 'location-hold-detection-server',
      component: () => import('../views/HoldDetectionServerView.vue'),
      props: true,
    },
    {
      path: '/location/:locationId/panorama',
      name: 'location-panorama',
      component: () => import('../views/PanoramaView.vue'),
      props: true,
      meta: { requiresAdmin: true },
    },
    {
      path: '/location/:locationId/jobs',
      name: 'location-jobs',
      component: () => import('../views/LocationJobsView.vue'),
      props: true,
    },
    {
      path: '/location/:locationId/problem/:problemId',
      name: 'boulder-problem-detail',
      component: () => import('../views/BoulderProblemDetailView.vue'),
      props: true,
    },
    {
      path: '/profile',
      name: 'profile',
      component: () => import('../views/UserProfileView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/user/:userId',
      name: 'user-profile',
      component: () => import('../views/UserProfileView.vue'),
      props: true,
    },
    {
      path: '/playground/splat',
      name: 'splat-playground',
      component: () => import('../views/SplatPlaygroundView.vue'),
      redirect: { name: 'splat-upload' },
      children: [
        {
          path: 'upload',
          name: 'splat-upload',
          component: () => import('../views/SplatUploadView.vue'),
        },
        {
          path: 'upload/examples',
          name: 'splat-examples',
          component: () => import('../views/SplatExamplesView.vue'),
        },
        {
          path: 'history',
          name: 'splat-history',
          component: () => import('../views/SplatHistoryView.vue'),
          meta: { requiresAdmin: true },
        },
        {
          path: 'prepare',
          name: 'splat-prepare',
          component: () => import('../views/PrepareFramesView.vue'),
        },
      ],
    },
    {
      // Splat vs photo, several frames at once. A page rather than an inline card: rendering
      // a comparison runs gsplat on the same GPU as training, so it must be deliberate.
      path: '/splat/:jobId/frames',
      name: 'splat-frames',
      component: () => import('../views/SplatFramesView.vue'),
      meta: { requiresAdmin: true },
    },
    {
      path: '/splat/:jobId/compare',
      name: 'splat-compare',
      component: () => import('../views/SplatCompareView.vue'),
      meta: { requiresAdmin: true },
    },
    {
      // Blind A/B: two jobs as clips from the same path, sides shuffled, votes and a tally (2026-10-27).
      path: '/splat/:jobId/blind/:otherId',
      name: 'splat-blind',
      component: () => import('../views/SplatBlindView.vue'),
      meta: { requiresAdmin: true },
    },
    {
      // Two jobs from the same photo poses, wiped against each other and the photo.
      path: '/splat/:jobId/vs/:otherId',
      name: 'splat-vs',
      component: () => import('../views/SplatVsView.vue'),
      meta: { requiresAdmin: true },
    },
    {
      path: '/splat/:splatId',
      name: 'splat-viewer',
      component: () => import('../views/SplatView.vue'),
    },
    {
      path: '/splat/:splatId/walk',
      name: 'splat-walk',
      // Fullscreen viewer: App.vue hides the floating chrome on these routes. The WhatsApp
      // button (fixed bottom-left, z-40) sat exactly on the mobile thumbstick and swallowed
      // every touch, and the analysis indicator (bottom-right, z-50) covers the up/down pad.
      meta: { fullscreen: true },
      component: () => import('../views/SplatWalkView.vue'),
    },
    {
      // Standalone POC: same walk/fly idea on PlayCanvas + SOG (13.7x smaller download,
      // SH preserved). Additive on purpose — walk v1 above keeps working on .ply.
      path: '/splat/:splatId/walk2',
      name: 'splat-walk2',
      meta: { fullscreen: true },
      component: () => import('../views/SplatWalk2View.vue'),
    },
    {
      // Rooms joined by glowing doorways (2026-12-01): /journey?rooms=<job>,<job>,...
      path: '/journey',
      name: 'splat-journey',
      meta: { fullscreen: true },
      component: () => import('../views/SplatJourneyView.vue'),
    },
    {
      path: '/splat/:splatId/holds',
      name: 'splat-hold-assign',
      component: () => import('../views/SplatHoldAssignView.vue'),
    },
  ],
});

// Route guard to protect authenticated and admin routes
router.beforeEach(async (to, from, next) => {
  const userStore = useUserStore();

  // Wait for auth to initialize
  await userStore.initAuth();

  // Check if route requires authentication
  if (to.meta.requiresAuth && !userStore.user) {
    next('/');
    return;
  }

  // Check if route requires admin
  if (to.meta.requiresAdmin && !userStore.canEditLocations) {
    next('/');
    return;
  }

  next();
});


// Scroll .app-content to top on route changes (since it's the scroll container, not window)
router.afterEach((to, from) => {
  if (to.path !== from.path) {
    const appContent = document.querySelector('.app-content');
    if (appContent) {
      appContent.scrollTop = 0;
    }
  }
});

// Handle chunk loading errors (e.g., after deployment when cached files reference old chunks)
router.onError((error) => {
  console.error('[router] Error:', error);
  if (/Failed to fetch dynamically imported module|Importing a module script failed/.test(error.message)) {
    console.warn('Chunk loading failed, reloading page:', error);
    // Force reload to clear cached chunks
    window.location.href = window.location.href;
  }
});

export default router;
