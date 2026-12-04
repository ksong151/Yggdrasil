import { describe, expect, it } from "vitest";
import { CiWorkflowSchema, ServiceListItemSchema } from "./dto";

const workflow = {
  name: "CI",
  path: ".github/workflows/ci.yml",
  triggers: ["push"],
  jobs: ["test"],
  source: { repo: "storefront", path: ".github/workflows/ci.yml", line: null },
  run: {
    state: "passing",
    status: "completed",
    conclusion: "success",
    url: "https://github.com/acme/storefront/actions/runs/1",
    runNumber: 3,
    headSha: "abc",
    updatedAt: "2026-12-01T14:03:00.000Z",
  },
};

describe("CI DTOs (spec 05)", () => {
  it("accepts a workflow with a run, and one without", () => {
    expect(CiWorkflowSchema.parse(workflow)).toEqual(workflow);
    expect(CiWorkflowSchema.parse({ ...workflow, run: null }).run).toBeNull();
  });

  it("rejects an unknown state and a non-https run URL", () => {
    expect(
      CiWorkflowSchema.safeParse({ ...workflow, run: { ...workflow.run, state: "green" } }).success,
    ).toBe(false);
    for (const url of ["javascript:alert(1)", "http://github.com/x"]) {
      expect(
        CiWorkflowSchema.safeParse({ ...workflow, run: { ...workflow.run, url } }).success,
      ).toBe(false);
    }
  });

  it("allows a null CI badge on catalog rows but not an unknown one", () => {
    const item = {
      id: "acme.x",
      name: "x",
      description: null,
      repo: "x",
      language: null,
      framework: null,
      owners: [],
    };
    expect(ServiceListItemSchema.safeParse({ ...item, ci: null }).success).toBe(true);
    expect(ServiceListItemSchema.safeParse({ ...item, ci: "failing" }).success).toBe(true);
    expect(ServiceListItemSchema.safeParse({ ...item, ci: "other" }).success).toBe(false);
  });
});
