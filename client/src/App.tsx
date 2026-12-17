import { useRoute } from "./lib/route";
import { Landing } from "./sections/Landing";
import { AppShell } from "./sections/AppShell";

export default function App() {
  const route = useRoute();
  return route.view === "landing" ? <Landing /> : <AppShell route={route} />;
}
