import { ToolLayout } from '@/components/tool/Pane'
import { GIT_RECIPES } from './gitRecipes'
import { RecipeList, type NameField } from './RecipeList'

const NAMES: NameField[] = [
  { id: 'branch', label: 'Branch', value: 'my-branch' },
  { id: 'main', label: 'Main branch', value: 'main' },
  { id: 'commit', label: 'Commit', value: 'a1b2c3d' },
  { id: 'file', label: 'File', value: 'src/app.ts' },
  { id: 'message', label: 'Message', value: 'Describe the change' },
  { id: 'text', label: 'Text to find', value: 'functionName' },
  { id: 'author', label: 'Author', value: 'Ada Lovelace <ada@example.com>' },
  { id: 'tag', label: 'Tag', value: 'v1.2.0' },
]

export default function GitCommands() {
  return (
    <ToolLayout>
      <RecipeList recipes={GIT_RECIPES} names={NAMES} shell placeholder="What do you want to do? For example: undo commit" />
    </ToolLayout>
  )
}
