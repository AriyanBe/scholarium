import { publicMetadata } from "../../../../packages/design/public-seo";
import { notFound } from "next/navigation";
import {
  InformationPage,
  information,
  isInfoPage,
  publicPages,
} from "../../../../packages/design/information";
import { donationLink } from "../../../../packages/shared-types/src/donations";

type Props = { params: Promise<{ page: string }> };
export function generateStaticParams() {
  return publicPages
    .filter((page) => page !== "account")
    .map((page) => ({ page }));
}
export async function generateMetadata({ params }: Props) {
  const { page } = await params;
  if (!isInfoPage(page)) notFound();
  return publicMetadata(page, information[page].name + " · Scholarium", information[page].intro);
}
export default async function Page({ params }: Props) {
  const { page } = await params;
  if (!isInfoPage(page)) notFound();
  return (
    <InformationPage
      page={page}
      workspace={process.env.NEXT_PUBLIC_APP_URL || "/account/"}
      support={
        page === "about" ? donationLink(process.env.DONATION_URL) : undefined
      }
    />
  );
}
