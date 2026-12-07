import tseslint from "typescript-eslint"
export default tseslint.config(
  { ignores: ["node_modules/**", ".venv/**", "dist/**", ".next/**"] },
  ...tseslint.configs.recommended
)
