export function createPageUrl(pageName: string) {
    return '/' + pageName.replace(/ /g, '-');
}

export function navigateToPage(pageName: string, searchParams?: URLSearchParams) {
    const search = searchParams?.toString();
    window.location.hash = `${createPageUrl(pageName)}${search ? `?${search}` : ''}`;
}