// Single-pass project auto-discovery for /stg-init Quickstart.
// Scans top-level manifests and test directories without modifying any file.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// Safely parses a JSON file when present, returning null on failure.
function readJsonSafe(filePath) {
  if (!existsSync(filePath)) {
    return null;
  }
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

// Safely reads UTF-8 text when present, returning empty string otherwise.
function readTextSafe(filePath) {
  if (!existsSync(filePath)) {
    return "";
  }
  try {
    return readFileSync(filePath, "utf8");
  } catch {
    return "";
  }
}

// Checks whether any relative path in a candidate list exists under projectDir.
function firstExisting(projectDir, relPaths) {
  for (const rel of relPaths) {
    if (existsSync(resolve(projectDir, rel))) {
      return rel;
    }
  }
  return "";
}

// Detects the preferred Node package manager from lockfiles.
function detectNodePm(projectDir) {
  if (existsSync(resolve(projectDir, "pnpm-lock.yaml"))) {
    return "pnpm";
  }
  if (existsSync(resolve(projectDir, "yarn.lock"))) {
    return "yarn";
  }
  if (existsSync(resolve(projectDir, "bun.lockb")) || existsSync(resolve(projectDir, "bun.lock"))) {
    return "bun";
  }
  return "npm";
}

// Scans a target project repository and proposes L1/L2/L3 and shared commands.
export function discoverProjectStack(projectDir) {
  const detectedTech = [];
  const candidates = {
    L1: null,
    L2: null,
    L3: null,
    buildCmd: "",
    lintCmd: "",
    formatCmd: ""
  };

  const topEntries = existsSync(projectDir)
    ? readdirSync(projectDir, { withFileTypes: true }).map((e) => e.name)
    : [];

  // Detect Go projects.
  if (existsSync(resolve(projectDir, "go.mod"))) {
    detectedTech.push("go");
    const unitDir = firstExisting(projectDir, ["internal", "pkg", "cmd"]) || ".";
    const integrationDir = firstExisting(projectDir, ["tests/integration", "test/integration", "integration"]);
    candidates.L1 = {
      tool: "go-test",
      dir: unitDir === "." ? "./..." : `./${unitDir}/...`,
      cmd: unitDir === "." ? "go test ./..." : `go test ./${unitDir}/...`,
      runtime: "local"
    };
    if (integrationDir) {
      candidates.L2 = {
        tool: "go-test",
        dir: `./${integrationDir}/...`,
        cmd: `go test -tags=integration ./${integrationDir}/...`,
        runtime: "local"
      };
    }
    candidates.buildCmd = candidates.buildCmd || "go test -run=^$ ./...";
    if (existsSync(resolve(projectDir, ".golangci.yml")) || existsSync(resolve(projectDir, ".golangci.yaml"))) {
      candidates.lintCmd = "golangci-lint run";
    } else {
      candidates.lintCmd = "go vet ./...";
    }
    candidates.formatCmd = "gofmt -w .";
  }

  // Detect Node.js / TypeScript projects.
  const pkg = readJsonSafe(resolve(projectDir, "package.json"));
  if (pkg) {
    detectedTech.push("node");
    const pm = detectNodePm(projectDir);
    const runPrefix = pm === "npm" ? "npm run" : pm;
    const scripts = pkg.scripts || {};
    const allDeps = {
      ...(pkg.dependencies || {}),
      ...(pkg.devDependencies || {})
    };

    if (allDeps.typescript || existsSync(resolve(projectDir, "tsconfig.json"))) {
      detectedTech.push("typescript");
    }

    const testTool = allDeps.vitest
      ? "vitest"
      : allDeps.jest
        ? "jest"
        : allDeps.mocha
          ? "mocha"
          : "node-test";

    const testDir = firstExisting(projectDir, ["tests", "test", "src/__tests__", "__tests__", "src"]);
    if (!candidates.L1 && scripts.test) {
      candidates.L1 = {
        tool: testTool,
        dir: testDir || "tests",
        cmd: `${pm} test`,
        runtime: "local"
      };
    } else if (!candidates.L1 && allDeps.vitest) {
      candidates.L1 = {
        tool: "vitest",
        dir: testDir || "src",
        cmd: `${pm === "npm" ? "npx" : pm} vitest run`,
        runtime: "local"
      };
    }

    if (!candidates.L2) {
      const l2Script = scripts["test:integration"]
        ? "test:integration"
        : scripts["test:api"]
          ? "test:api"
          : "";
      if (l2Script) {
        candidates.L2 = {
          tool: testTool,
          dir: firstExisting(projectDir, ["tests/integration", "test/integration", "tests/api"]) || "tests",
          cmd: `${runPrefix} ${l2Script}`,
          runtime: "in-process"
        };
      }
    }

    if (!candidates.buildCmd) {
      if (scripts.typecheck) {
        candidates.buildCmd = `${runPrefix} typecheck`;
      } else if (scripts.build) {
        candidates.buildCmd = `${runPrefix} build`;
      } else if (allDeps.typescript) {
        candidates.buildCmd = "npx tsc --noEmit";
      }
    }
    if (!candidates.lintCmd && scripts.lint) {
      candidates.lintCmd = `${runPrefix} lint`;
    }
    if (!candidates.formatCmd && scripts.format) {
      candidates.formatCmd = `${runPrefix} format`;
    }
  }

  // Detect Python projects.
  if (
    existsSync(resolve(projectDir, "pyproject.toml")) ||
    existsSync(resolve(projectDir, "pytest.ini")) ||
    existsSync(resolve(projectDir, "requirements.txt"))
  ) {
    detectedTech.push("python");
    const pyproject = readTextSafe(resolve(projectDir, "pyproject.toml"));
    const useUv = existsSync(resolve(projectDir, "uv.lock"));
    const runnerPrefix = useUv ? "uv run " : "";
    const unitDir = firstExisting(projectDir, ["tests/unit", "tests", "test"]) || "tests";
    if (!candidates.L1) {
      candidates.L1 = {
        tool: "pytest",
        dir: unitDir,
        cmd: `${runnerPrefix}pytest ${unitDir}`,
        runtime: "local"
      };
    }
    const intDir = firstExisting(projectDir, ["tests/integration", "test/integration"]);
    if (!candidates.L2 && intDir) {
      candidates.L2 = {
        tool: "pytest",
        dir: intDir,
        cmd: `${runnerPrefix}pytest ${intDir}`,
        runtime: "in-process"
      };
    }
    if (!candidates.lintCmd && pyproject.includes("ruff")) {
      candidates.lintCmd = `${runnerPrefix}ruff check .`;
    }
    if (!candidates.formatCmd && pyproject.includes("ruff")) {
      candidates.formatCmd = `${runnerPrefix}ruff format .`;
    }
  }

  // Detect Rust projects.
  if (existsSync(resolve(projectDir, "Cargo.toml"))) {
    detectedTech.push("rust");
    if (!candidates.L1) {
      candidates.L1 = {
        tool: "cargo-test",
        dir: "src",
        cmd: "cargo test --lib",
        runtime: "local"
      };
    }
    if (!candidates.L2 && existsSync(resolve(projectDir, "tests"))) {
      candidates.L2 = {
        tool: "cargo-test",
        dir: "tests",
        cmd: "cargo test --tests",
        runtime: "in-process"
      };
    }
    candidates.buildCmd = candidates.buildCmd || "cargo check --tests";
    candidates.lintCmd = candidates.lintCmd || "cargo clippy --all-targets";
    candidates.formatCmd = candidates.formatCmd || "cargo fmt";
  }

  // Detect Java / Kotlin (Gradle or Maven).
  if (
    existsSync(resolve(projectDir, "build.gradle")) ||
    existsSync(resolve(projectDir, "build.gradle.kts"))
  ) {
    detectedTech.push("gradle");
    const gradleBin = existsSync(resolve(projectDir, "gradlew")) ? "./gradlew" : "gradle";
    if (!candidates.L1) {
      candidates.L1 = {
        tool: "junit",
        dir: "src/test",
        cmd: `${gradleBin} test`,
        runtime: "local"
      };
    }
    candidates.buildCmd = candidates.buildCmd || `${gradleBin} testClasses`;
  } else if (existsSync(resolve(projectDir, "pom.xml"))) {
    detectedTech.push("maven");
    const mvnBin = existsSync(resolve(projectDir, "mvnw")) ? "./mvnw" : "mvn";
    if (!candidates.L1) {
      candidates.L1 = {
        tool: "junit",
        dir: "src/test",
        cmd: `${mvnBin} test`,
        runtime: "local"
      };
    }
    candidates.buildCmd = candidates.buildCmd || `${mvnBin} test-compile`;
  }

  // Detect L3 black-box suites (Bruno / Playwright / Cypress).
  const brunoDir = firstExisting(projectDir, [
    "bruno.json",
    "tests/bruno/bruno.json",
    "bruno/bruno.json",
    "e2e/bruno/bruno.json"
  ]);
  if (brunoDir) {
    detectedTech.push("bruno");
    const folder = brunoDir === "bruno.json" ? "." : brunoDir.replace(/\/bruno\.json$/, "");
    candidates.L3 = {
      tool: "bruno",
      dir: folder,
      cmd: `bru run ${folder} --env local`,
      runtime: existsSync(resolve(projectDir, "docker-compose.yml")) ||
        existsSync(resolve(projectDir, "docker-compose.yaml")) ||
        existsSync(resolve(projectDir, "compose.yml"))
        ? "docker"
        : "local"
    };
  }

  const playwrightCfg = topEntries.find((name) => /^playwright\.config\./.test(name));
  if (!candidates.L3 && playwrightCfg) {
    detectedTech.push("playwright");
    candidates.L3 = {
      tool: "playwright",
      dir: firstExisting(projectDir, ["e2e", "tests/e2e", "playwright"]) || "e2e",
      cmd: "npx playwright test",
      runtime: "local"
    };
  }

  const hasDockerCompose = Boolean(
    firstExisting(projectDir, ["docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml"])
  );
  if (hasDockerCompose) {
    detectedTech.push("docker-compose");
  }

  const hasMakefile = existsSync(resolve(projectDir, "Makefile"));
  if (hasMakefile) {
    detectedTech.push("makefile");
  }

  const confidence = detectedTech.length > 0 && candidates.L1 ? "high" : detectedTech.length > 0 ? "medium" : "low";

  return {
    detectedTech,
    hasDockerCompose,
    hasMakefile,
    candidates,
    confidence
  };
}
