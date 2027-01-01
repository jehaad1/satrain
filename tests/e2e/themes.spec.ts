import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { settled } from "./helpers.ts";

/** Three looks made with a host's stylesheet alone (`apps/playground/src/themes.css`). */
for (const [id, accent, radius] of [
  ["press", "rgb(11, 11, 12)", "0px"],
  ["studio", "rgb(94, 234, 212)", "3px"],
  ["garden", "rgb(106, 75, 232)", "26px"],
] as const)
  for (const lang of ["en", "ar"])
    test(`a theme of the host's own reaches the text and the menus, and stays readable: ${id} (${lang})`, async ({
      page,
    }) => {
      await page.goto(`/themes.html?theme=${id}&lang=${lang}`);
      const prose = page.locator(".satrain-prose[contenteditable=true]");
      await expect(prose).toBeVisible();
      const checked = prose.locator('[data-checked="true"] input').first();
      await expect(checked).toHaveCSS("background-color", accent);

      await prose.locator("> p strong").first().dblclick();
      const bar = page.locator(".satrain-bubble");
      await expect(bar).toBeVisible();
      await bar.locator("button").first().click();
      const menu = page.locator(".satrain-menu").first();
      await expect(menu).toBeVisible();
      await settled(page);
      await expect(menu).toHaveCSS("border-top-left-radius", radius);
      const same = await menu.evaluate((el) => {
        const root = el.ownerDocument.querySelector(".satrain-root:not(.satrain-portal)");
        const of = (node: Element | null): string =>
          node ? getComputedStyle(node).getPropertyValue("--satrain-accent") : "";
        return of(el) !== "" && of(el) === of(root);
      });
      expect(same).toBe(true);
      const found = await new AxeBuilder({ page })
        .disableRules(["region", "landmark-one-main", "page-has-heading-one", "heading-order"])
        .analyze();
      expect(
        found.violations.flatMap((v) =>
          v.nodes.map((n) => `${v.id}: ${n.target} ${n.html.slice(0, 80)}`),
        ),
      ).toEqual([]);
    });
