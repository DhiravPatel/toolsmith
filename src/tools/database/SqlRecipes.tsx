import { useMemo } from 'react'
import { ToolLayout } from '@/components/tool/Pane'
import { Segmented } from '@/components/ui/Field'
import { useToolState } from '@/hooks/useToolState'
import { RecipeList, type NameField } from '../daily/RecipeList'
import { sqlRecipes } from './recipesSql'
import { SQL_DIALECTS, type SqlDialect } from './rowsToSql'

const NAMES: NameField[] = [
  { id: 'table', label: 'Table', value: 'orders' },
  { id: 'id', label: 'ID column', value: 'id' },
  { id: 'column', label: 'Column to check or group by', value: 'customer_id' },
  { id: 'date_column', label: 'Date column', value: 'created_at' },
  { id: 'number_column', label: 'Number column', value: 'total' },
  { id: 'child', label: 'Child table', value: 'order_items' },
  { id: 'child_column', label: 'Column that points to the parent', value: 'order_id' },
  { id: 'process', label: 'Process number', value: '12345' },
  { id: 'database', label: 'Database', value: 'shop' },
  { id: 'user', label: 'New user', value: 'report_reader' },
]

export default function SqlRecipes() {
  const [dialect, setDialect] = useToolState<SqlDialect>('dialect', 'postgresql')
  const recipes = useMemo(() => sqlRecipes(dialect), [dialect])
  return (
    <ToolLayout>
      <RecipeList recipes={recipes} names={NAMES} placeholder="What do you need? For example: duplicates, locks, table size" options={<Segmented label="Database" value={dialect} onChange={setDialect} options={SQL_DIALECTS} size="md" />} />
    </ToolLayout>
  )
}
