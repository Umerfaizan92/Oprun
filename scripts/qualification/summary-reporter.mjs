// One JSON record per completed file, followed by the aggregate record.
export default async function* report(source) {
  for await (const { type, data } of source) {
    if (type === 'test:summary') yield JSON.stringify(data) + '\n';
  }
}
