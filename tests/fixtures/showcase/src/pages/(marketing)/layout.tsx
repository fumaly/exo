import { component, type Props } from 'jango-web';

export default component(function MarketingLayout({ children }: Props) {
  return (
    <div class="marketing" data-layout="marketing">
      <p id="marketing-banner">Marketing layout</p>
      {children}
    </div>
  );
});
