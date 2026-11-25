import { publicMetadata } from "../../../../packages/design/public-seo";
import { information } from "../../../../packages/design/information";

export const metadata = {
  ...publicMetadata("account", information.account.name, information.account.intro),
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
