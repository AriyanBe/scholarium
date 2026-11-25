import { publicMetadata } from "../../../../../packages/design/public-seo";
import { notFound } from "next/navigation";
import {
  InformationPage,
  information,
  isInfoPage,
  publicPages,
} from "../../../../../packages/design/information";
import { donationLink } from "../../../../../packages/shared-types/src/donations";

type Props = { params: Promise<{ page: string }> };
export function generateStaticParams() {
  return publicPages.map((page) => ({ page }));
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
    <InformationPage standaloneFooter={false}
      page={page}
      workspace={"/workspace"}
      support={
        page === "about" ? donationLink(process.env.DONATION_URL) : undefined
      }
    />
  );
}
