import AppProviders from "./AppProviders.jsx";
import AppRoutes from "./routes.jsx";
export default function App(props) {
  return (
    <AppProviders {...props}>
      <AppRoutes />
    </AppProviders>
  );
}
