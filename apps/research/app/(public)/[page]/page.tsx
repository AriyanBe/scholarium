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
  return {
    title: information[page].name + " · Scholarium",
    description: information[page].intro,
    alternates: { canonical: "https://scholarium.app/" + page },
  };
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
