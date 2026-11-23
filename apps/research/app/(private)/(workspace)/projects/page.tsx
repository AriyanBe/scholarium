import { Projects } from "../../../../components/projects";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ project?: string; entry?: string }>;
}) {
  const params = await searchParams;
  const id = (value: unknown) =>
    typeof value === "string" && /^[a-f0-9-]{36}$/i.test(value)
      ? value
      : undefined;
  const project = id(params.project);
  const entry = id(params.entry);
  return (
    <Projects
      key={project + ":" + entry}
      initialProject={project}
      initialEntry={entry}
    />
  );
}
