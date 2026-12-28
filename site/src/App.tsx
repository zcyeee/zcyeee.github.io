import { RouterProvider } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { createReadingRouter } from '@/hooks/use-reading-position';
import { About } from '@/pages/About';
import { Blog } from '@/pages/blog/Blog';
import { BlogPost } from '@/pages/BlogPost';
import { Archive } from '@/pages/Archive';
import { Gallery } from '@/pages/gallery/Gallery';
import { NotFound } from '@/pages/NotFound';

// Data router coordinates the old-page snapshot with the actual React commit,
// including interrupted navigation and browser back/forward.
const router = createReadingRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <Blog /> },
      { path: 'blog', element: <Blog /> },
      { path: 'blog/:slug', element: <BlogPost /> },
      { path: 'archive', element: <Archive /> },
      { path: 'gallery', element: <Gallery /> },
      { path: 'about', element: <About /> },
      { path: '*', element: <NotFound /> },
    ],
  },
], { basename: import.meta.env.BASE_URL });

if (import.meta.hot) import.meta.hot.dispose(() => router.dispose());

function App() {
  return <RouterProvider router={router} />;
}

export default App;
